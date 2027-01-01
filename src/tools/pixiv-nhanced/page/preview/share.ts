// The preview's share button: the tool's share, as on an artwork's page, by
// the same settings and in the same words. A click copies the link of the
// image shown (the work's own, from its first image, #107) at once, in the
// click, as the clipboard wants it, then bookmarks the work (by pixiv's own
// heart on its thumbnail where that can be clicked) and follows its artist. A
// list's page has no Follow button, so pixiv is asked first whether the artist
// is followed, which ends it on the followed feed, and else the background
// script follows through the work's page (`askFollow`).
//
// It is pressed where the work is bookmarked, and a click then takes the
// bookmark back, and copies nothing. What is under way is said in a toast of
// each share's own, so that the owner can go on in the preview meanwhile.
import { h, iconElement } from "@/page/h";
import { SHARE_ICON } from "../../../twitter-nhanced/icon";
import { askFollow } from "../../follow";
import { workLink } from "../../link";
import type { Settings } from "../../settings";
import {
  fellShort,
  type Followed,
  sharedWords,
  UNDER_WAY,
  undoneWords,
} from "../../words";
import { labelOf } from "../share-button";
import type { Press } from "../steps";
import { stepToast } from "../toast";
import type { WorkStore } from "./work-store";

export type ShareButton = {
  button: HTMLButtonElement;
  /**
   * Show the button for the work `id` at its image `image`, counted from 1;
   * `press` clicks pixiv's own heart of it.
   */
  render(id: string, image: number, press: Press): void;
};

export function createShareButton({
  kept,
  store,
  copy = (text) => navigator.clipboard.writeText(text),
  follow = askFollow,
}: {
  /** The settings as they are now, which the caller keeps current. */
  kept: Pick<Settings, "linkHost" | "follow">;
  store: WorkStore;
  /** Put the link on the clipboard: the browser's, or a test's. */
  copy?: (text: string) => Promise<void>;
  /** Have the background script follow a work's artist: its port, or a test's. */
  follow?: typeof askFollow;
}): ShareButton {
  let shown: { id: string; image: number; press: Press } | null = null;
  const busy = new Set<string>();

  const button = h(
    "button",
    {
      type: "button",
      class: "pnx-lb-btn pnx-lb-share",
      "aria-pressed": "false",
      on: { click: () => void clicked() },
    },
    iconElement(SHARE_ICON, "pnx-lb-icon"),
  );

  function draw() {
    if (!shown) return;
    const { id } = shown;
    const pressed = !!store.bookmark(id)?.bookmarked;
    const does = labelOf(pressed, kept.follow, store.get(id)?.userName || null);
    // With its key at the end, as the bar's other buttons have theirs.
    const words = `${does} (E)`;
    button.setAttribute("aria-pressed", String(pressed));
    button.setAttribute("aria-label", words);
    button.title = words;
    if (busy.has(id)) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }

  /** Follow the work's artist, where the account does not follow them yet. */
  async function followArtist(
    id: string,
    userId: string,
    artist: string | null,
    say: (words: string) => void,
  ): Promise<Followed> {
    if ((await store.followed(userId)) === true) return "already";
    const following = UNDER_WAY.follow(artist);
    say(following);
    return follow(id, (step) =>
      say(step === "waiting" ? "Waiting for the share before it…" : following),
    );
  }

  async function share(
    { id, image, press }: NonNullable<typeof shown>,
    copying: Promise<void>,
  ) {
    const said = stepToast();
    try {
      await copying;
    } catch {
      said.end("The link could not be copied, so nothing else was done.", {
        failed: true,
      });
      return;
    }
    const follows = kept.follow;
    said.step(UNDER_WAY.share(image));
    const marked = await store.setBookmark(id, true, press);
    if (!("bookmark" in marked)) {
      said.end(sharedWords(marked, { image }), { failed: fellShort(marked) });
      return;
    }
    const work = await store.load(id);
    const artist = work?.userName || null;
    let followed: Followed = "off";
    if (follows && !work) followed = "unknown";
    // Nobody follows themselves.
    else if (follows && work && work.userId !== store.self)
      followed = await followArtist(id, work.userId, artist, said.step);
    const shared = { bookmark: marked.bookmark, follow: followed, artist };
    said.end(sharedWords(shared, { image }), { failed: fellShort(shared) });
  }

  async function takeBack(id: string, press: Press) {
    const said = stepToast();
    said.step(UNDER_WAY.undo);
    const undone = await store.setBookmark(id, false, press);
    said.end(undoneWords(undone), { failed: fellShort(undone) });
  }

  async function clicked() {
    if (!shown || busy.has(shown.id)) return;
    const sharing = shown;
    const { id, image, press } = sharing;
    const pressed = !!store.bookmark(id)?.bookmarked;
    // At once, in the click: the clipboard takes it only while the click counts.
    const copying = pressed ? null : copy(workLink(kept.linkHost, id, image));
    busy.add(id);
    draw();
    try {
      if (copying) await share(sharing, copying);
      else await takeBack(id, press);
    } finally {
      busy.delete(id);
      draw();
    }
  }

  return {
    button,
    render(id, image, press) {
      shown = { id, image, press };
      draw();
    },
  };
}
