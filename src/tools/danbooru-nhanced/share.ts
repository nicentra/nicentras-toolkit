// Sharing a post's source from the preview (#76), in the background script:
// the page has copied the link and asks, naming the post alone; this asks
// Danbooru's API for the post's source, works out where it is, and shares
// it there, or takes the share back, saying each step and what came of it
// in words, which the preview shows.
//
// On X, the share is Twitter nHanced's (`shareOnX`), by its settings; on
// pixiv, it is Pixiv nHanced's (`shareOnPixiv`), by its settings. Both
// act as the account signed in in Firefox's default cookie store, so only a
// tab outside containers and private windows asks. Both work in the
// background script's one hidden tab, one share after the other
// (`inHiddenTab`): a share asked while another is under way waits for it,
// and says so.

import { shareOnPixiv } from "../pixiv-nhanced/on-pixiv";
import {
  fellShort as pixivFellShort,
  sharedWords as pixivSharedWords,
  undoneWords as pixivUndoneWords,
} from "../pixiv-nhanced/words";
import { shareOnX } from "../twitter-nhanced/on-x";
import {
  fellShort,
  sharedWords,
  stepWords,
  undoneWords,
  undoStepWords,
} from "../twitter-nhanced/words";
import { SITE } from "./site";
import { sourceKind } from "./source";

/** What the page asks: share the post, or take its share back. */
export type ShareAsk = { post: number; undo: boolean };

/**
 * What came of it, in words; whether the post is shared now as far as the
 * button shows it: pressed once a share went through, until an undo did; and
 * whether something that was asked for was not done, which the note shows.
 */
export type ShareEnd = { words: string; shared: boolean; fellShort: boolean };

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
      begins: () => step("Opening the post on Twitter…"),
      step: (begun) => step(undo ? undoStepWords(begun) : stepWords(begun, null)),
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
        fellShort: fellShort(shared),
      };
    }
    const { undone } = onX;
    return {
      words: undoneWords(undone, { onX: true }),
      shared: undone.signedOut || !through(undone.like) || !through(undone.repost),
      fellShort: fellShort(undone),
    };
  }
  if (kind.kind === "pixiv") {
    const onPixiv = await shareOnPixiv(String(kind.id), undo, {
      waiting: () => step(WAITING),
      begins: () =>
        step(undo ? "Taking the bookmark back on pixiv…" : "Bookmarking on pixiv…"),
    });
    if ("noLeave" in onPixiv)
      throw failed(
        undo,
        "Firefox does not let the extension into pixiv, so nothing was done there: allow it in the extension's permissions, in about:addons.",
      );
    if ("slow" in onPixiv)
      throw failed(
        undo,
        "pixiv did not show the work in time, so nothing was done there.",
      );
    if ("notShown" in onPixiv)
      throw failed(
        undo,
        "pixiv did not show the work: it may be gone, or hidden from you. Nothing was done there.",
      );
    if ("shared" in onPixiv) {
      const { shared } = onPixiv;
      return {
        words: pixivSharedWords(shared, { onPixiv: true, image: kind.image }),
        shared: "bookmark" in shared && through(shared.bookmark),
        fellShort: pixivFellShort(shared),
      };
    }
    const { undone } = onPixiv;
    return {
      words: pixivUndoneWords(undone, { onPixiv: true }),
      shared: !("bookmark" in undone) || !through(undone.bookmark),
      fellShort: pixivFellShort(undone),
    };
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
