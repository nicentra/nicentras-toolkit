// Sharing a post's source from the preview (#76), in the background script:
// the page has copied the link and asks, naming the post alone; this asks
// Danbooru's API for the post's source, works out where it is, and shares
// it there, or takes the share back, saying each step and what came of it
// in words, which the preview shows.
//
// On X, the share is Twitter nHanced's (`shareOnX`), by its settings; on
// pixiv, it is this tool's (`shareOnPixiv`), with its `followOnPixiv`. Both
// act as the account signed in in Firefox's default cookie store, so only a
// tab outside containers and private windows asks. Both work in the
// background script's one hidden tab, one share after the other
// (`inHiddenTab`): a share asked while another is under way waits for it,
// and says so.

import { browser } from "wxt/browser";
import { shareOnX } from "../twitter-nhanced/on-x";
import { sharedWords, undoneWords } from "../twitter-nhanced/words";
import { PIXIV_ORIGINS, type PixivEnd, type PixivOutcome, shareOnPixiv } from "./pixiv";
import * as settings from "./settings";
import { SITE } from "./site";
import { sourceKind } from "./source";

/** What the page asks: share the post, or take its share back. */
export type ShareAsk = { post: number; undo: boolean };

/**
 * What came of it, in words, and whether the post is shared now as far as
 * the button shows it: pressed once a share went through, until an undo did.
 */
export type ShareEnd = { words: string; shared: boolean };

/** What stood in the way, in the words the page shows. */
export class Failure extends Error {}

/** The default cookie store: no container, no private window. */
const DEFAULT_STORE = "firefox-default";

/** What a share says while it waits for the one before it, in the tab both work in. */
export const WAITING = "Waiting for the share before it…";

/** Whether a step went through: done now, or so already. */
const through = (outcome: string) => outcome === "done" || outcome === "already";

/** What stood in the way, after the copy the page made where it shares. */
const failed = (undo: boolean, words: string) =>
  new Failure(undo ? words : `Copied the link. ${words}`);

/**
 * Share the post `post` where its source is, or take the share back, for a
 * page in the cookie store `store`; `step` hears each step.
 */
export async function sharePost(
  { post, undo }: ShareAsk,
  { store, step }: { store: string | undefined; step: (words: string) => void },
): Promise<ShareEnd> {
  if (store !== DEFAULT_STORE)
    throw failed(
      undo,
      "Sharing works from tabs outside containers and private windows, so nothing else was done.",
    );

  step("Asking Danbooru for the post's source…");
  const kind = sourceKind(await sourceOf(post, undo));
  if (kind.kind === "x") {
    const onX = await shareOnX(kind.id, undo, {
      waiting: () => step(WAITING),
      begins: () =>
        step(
          undo
            ? "Taking the share back on Twitter…"
            : "Liking and retweeting on Twitter…",
        ),
    });
    if ("slow" in onX)
      throw failed(
        undo,
        "Twitter did not show the post in time, so nothing was done there.",
      );
    if ("notShown" in onX)
      throw failed(
        undo,
        "Twitter did not show the post: it may be gone, or hidden from you. Nothing was done there.",
      );
    if ("shared" in onX) {
      const { shared } = onX;
      return {
        words: sharedWords(shared, { onX: true }),
        shared: !shared.signedOut && through(shared.like) && through(shared.repost),
      };
    }
    const { undone } = onX;
    return {
      words: undoneWords(undone, { onX: true }),
      shared: undone.signedOut || !through(undone.like) || !through(undone.repost),
    };
  }
  if (kind.kind === "pixiv") {
    // Where the owner took the leave back (in about:addons), the tab would
    // show a page the extension may not read: that is said instead.
    if (!(await browser.permissions.contains({ origins: PIXIV_ORIGINS })))
      throw failed(
        undo,
        "Firefox does not let the extension into pixiv, so nothing was done there: allow it in the extension's permissions, in about:addons.",
      );
    const follow = await settings.get("followOnPixiv");
    const onPixiv = await shareOnPixiv(kind.id, { undo, follow }, undefined, {
      waiting: () => step(WAITING),
      begins: () =>
        step(undo ? "Taking the bookmark back on pixiv…" : "Bookmarking on pixiv…"),
    });
    return pixivEnd(onPixiv, undo);
  }
  throw failed(
    undo,
    "The post's source is on neither Twitter nor pixiv: there is nothing to share.",
  );
}

/** The post's source and pixiv's id of it, as Danbooru's API gives them, without cookies. */
async function sourceOf(
  post: number,
  undo: boolean,
): Promise<{ source: string | null; pixiv_id: number | null }> {
  let answer: unknown;
  try {
    const response = await fetch(`${SITE}/posts/${post}.json?only=id,source,pixiv_id`, {
      credentials: "omit",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(String(response.status));
    answer = await response.json();
  } catch {
    throw failed(
      undo,
      "Danbooru did not give the post's source, so nothing else was done.",
    );
  }
  const { id, source, pixiv_id } = (answer ?? {}) as Record<string, unknown>;
  if (id !== post)
    throw failed(
      undo,
      "Danbooru did not give the post's source, so nothing else was done.",
    );
  return {
    source: typeof source === "string" ? source : null,
    pixiv_id: typeof pixiv_id === "number" ? pixiv_id : null,
  };
}

/** Why a step on pixiv was not done. */
const PIXIV_WHY: Partial<Record<PixivOutcome, string>> = {
  missing: "no Follow button was found on pixiv's page",
  slow: "pixiv did not answer in time",
  refused: "pixiv refused it",
  unclear: "pixiv's button said neither Follow nor Following, so it was left alone",
};

/** What came of it on pixiv, in words, and whether the work is shared now. */
export function pixivEnd(end: PixivEnd, undo: boolean): ShareEnd {
  if ("slow" in end)
    throw failed(
      undo,
      "pixiv did not show the work in time, so nothing was done there.",
    );
  if ("elsewhere" in end)
    throw failed(undo, "pixiv led to another page, so nothing was done there.");
  if ("unread" in end)
    throw failed(undo, "pixiv's page could not be read, so nothing was done there.");
  if ("signedOut" in end)
    throw failed(
      undo,
      "pixiv is signed out in Firefox's tabs outside containers, so nothing was done there: sign in to pixiv there.",
    );
  if ("gone" in end)
    throw failed(undo, "pixiv shows no such work, so nothing was done there.");

  const { bookmark, follow, artist } = end;
  const who = artist ?? "the artist";
  const sentences: string[] = [];
  if (undo) {
    if (bookmark === "done") sentences.push("Took back the bookmark on pixiv.");
    else if (bookmark === "already") sentences.push("It was not bookmarked on pixiv.");
    else sentences.push(`The bookmark was not taken back: ${PIXIV_WHY[bookmark]}.`);
    return { words: sentences.join(" "), shared: !through(bookmark) };
  }

  sentences.push(
    bookmark === "done" && follow === "done"
      ? `Copied the link, bookmarked on pixiv, and followed ${who}.`
      : bookmark === "done"
        ? "Copied the link and bookmarked on pixiv."
        : follow === "done"
          ? `Copied the link and followed ${who} on pixiv.`
          : "Copied the link.",
  );
  if (bookmark === "already") sentences.push("It was bookmarked on pixiv already.");
  if (follow === "already") sentences.push(`You follow ${who} on pixiv already.`);
  if (!through(bookmark)) sentences.push(`Not bookmarked: ${PIXIV_WHY[bookmark]}.`);
  if (!through(follow) && follow !== "off")
    sentences.push(`${artist ?? "The artist"} was not followed: ${PIXIV_WHY[follow]}.`);
  return { words: sentences.join(" "), shared: through(bookmark) };
}
