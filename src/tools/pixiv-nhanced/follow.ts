// How the preview over pixiv's lists has an artist followed (#95). A
// follow is a click on pixiv's own Follow button (`page/steps.ts` says why),
// and a list's page has none, so the background script clicks it on the
// work's page, in its hidden tab (`followOnPixiv` of `on-pixiv.ts`).
//
// The page asks over a port (`runtime.connect`), so that it hears where a
// share before this one is still under way in that tab, as Danbooru
// nHanced's share does. The port's first message is the one it is for: the
// tool, what is asked and the work's id, and no field more. The listener
// answers only this extension's content script on a page of pixiv's, and acts
// only for a tab of Firefox's default cookie store: the hidden tab is in that
// one, and another store's tab is another account's, or nobody's. What it
// does is no more than the owner does by hand on the work's page, on a click
// in the preview. What goes back is a word of a known few, and nothing of a
// session.
import { type Browser, browser } from "wxt/browser";
import { keptAwake } from "@/background/awake";
import { isWorkId } from "./link";
import { followOnPixiv, type OnPixiv } from "./on-pixiv";
import { SITE } from "./site";
import { type Followed, NOT_FOLLOWED } from "./words";

const TOOL = "pixiv-nhanced";

/** What the page asks: follow the artist of the work `work`. */
type FollowMessage = { tool: typeof TOOL; ask: "follow"; work: string };

/** Where the follow is meanwhile: it waits for a share before it, or its turn has come. */
export type FollowStep = "waiting" | "begins";

/** What goes back over the port: each step, then what came of it. */
type Heard = { step: FollowStep } | { end: Followed };

/** Firefox's tab, which the types (Chrome's) lack: the cookie store it is in. */
interface FirefoxTab extends Browser.tabs.Tab {
  cookieStoreId?: string;
}

/** The default cookie store: no container, no private window. */
const DEFAULT_STORE = "firefox-default";

const isEnd = (end: unknown): end is Followed =>
  typeof end === "string" &&
  (["done", "already", "off", "missing", "slow", "refused"].includes(end) ||
    Object.hasOwn(NOT_FOLLOWED, end));

/** Have the artist of the work `work` followed, from the page. It never rejects: what stood in the way is an end. */
export function askFollow(
  work: string,
  onStep: (step: FollowStep) => void,
): Promise<Followed> {
  return new Promise((resolve) => {
    let port: Browser.runtime.Port;
    try {
      port = browser.runtime.connect({ name: TOOL });
    } catch {
      // The extension was updated, or taken away, since the page was loaded.
      resolve("failed");
      return;
    }
    port.onMessage.addListener((heard: unknown) => {
      if (typeof heard !== "object" || heard === null) return;
      if ("step" in heard && (heard.step === "waiting" || heard.step === "begins")) {
        onStep(heard.step);
        return;
      }
      if (!("end" in heard)) return;
      port.disconnect();
      resolve(isEnd(heard.end) ? heard.end : "failed");
    });
    // Once it has ended, this changes nothing.
    port.onDisconnect.addListener(() => resolve("failed"));
    port.postMessage({ tool: TOOL, ask: "follow", work } satisfies FollowMessage);
  });
}

/** Have the background script answer the preview's asks, from the tool's pages on pixiv. */
export function listen(): void {
  browser.runtime.onConnect.addListener((port: Browser.runtime.Port) => {
    if (port.name !== TOOL) return;
    const sender = port.sender;
    if (!sender || !fromPixiv(sender)) {
      port.disconnect();
      return;
    }
    let open = true;
    port.onDisconnect.addListener(() => {
      open = false;
    });
    const say = (heard: Heard) => {
      if (open) port.postMessage(heard);
    };
    // The first message is the one the port is for; there is no second.
    const heard = (message: unknown) => {
      port.onMessage.removeListener(heard);
      if (!isFollowMessage(message)) {
        port.disconnect();
        return;
      }
      if ((sender.tab as FirefoxTab | undefined)?.cookieStoreId !== DEFAULT_STORE) {
        say({ end: "store" });
        return;
      }
      keptAwake(() =>
        followOnPixiv(message.work, {
          waiting: () => say({ step: "waiting" }),
          begins: () => say({ step: "begins" }),
        }),
      ).then(
        (end) => say({ end: followedOf(end) }),
        () => say({ end: "failed" }),
      );
    };
    port.onMessage.addListener(heard);
  });
}

/** What came of the follow, of what came of the work's page. */
function followedOf(end: OnPixiv): Followed {
  if ("slow" in end) return "slow";
  if ("noLeave" in end) return "noLeave";
  if ("notShown" in end) return "unshown";
  if (!("shared" in end)) return "failed";
  const { shared } = end;
  if ("follow" in shared) return shared.follow;
  return "signedOut" in shared ? "signedOut" : "unshown";
}

/** Whether `message` asks for a follow, field by field. */
export function isFollowMessage(message: unknown): message is FollowMessage {
  if (typeof message !== "object" || message === null || Array.isArray(message))
    return false;
  const { tool, ask, work, ...rest } = message as Record<string, unknown>;
  return (
    Object.keys(rest).length === 0 &&
    tool === TOOL &&
    ask === "follow" &&
    isWorkId(work)
  );
}

/** Whether it came from this extension's content script on a page of pixiv's. */
export function fromPixiv(sender: Browser.runtime.MessageSender): boolean {
  if (sender.id !== browser.runtime.id || !sender.url) return false;
  try {
    return new URL(sender.url).origin === SITE;
  } catch {
    return false;
  }
}
