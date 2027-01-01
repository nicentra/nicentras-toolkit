// The bar at the foot of the preview: on the left what is known of the work
// shown (its place in the list and the list's page, its title, its artist,
// whom it is for, its size, and the place among its images), on the right
// what can be done with it. Long titles are cut, and the controls never.
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Heart,
  type IconNode,
  Images,
  Pause,
  Play,
  Settings as Gear,
  Tag,
} from "lucide";
import { h, iconElement } from "@/page/h";
import { type Panel, panelOver } from "@/page/panel";
import type { Artwork, Picture, Tag as WorkTag } from "./work";

export const icon = (node: IconNode) => iconElement(node, "pnx-lb-icon");

/** What the bar shows: all of it is as the preview knows it now. */
export type Known = {
  /** The work's place in the list, and how long that is. */
  place: number;
  places: number;
  /** pixiv's page of the list, where the list has pages. */
  page: number | null;
  /** The work's page on pixiv, as its thumbnail links to it. */
  href: string;
  /** The language pixiv is under, as its links say it: `/en`, or nothing. */
  language: string;
  work: Artwork | undefined;
  /** The image shown, and its place among the work's. */
  picture: Picture | undefined;
  at: number;
  bookmark: { bookmarked: boolean; count: number } | null;
  /** Whether a ugoira plays, or null where none is there to. */
  playing: boolean | null;
  /** Whether a tag's English is shown beside it. */
  translations: boolean;
};

export type Bar = {
  element: HTMLElement;
  /** The tags, over their button: what the preview lays over the page. */
  panel: HTMLElement;
  tags: Panel;
  render(known: Known): void;
  /** The address the work is opened at. */
  readonly href: string;
};

const RESTRICTED = ["", "R-18", "R-18G"] as const;

/** A tag's search on pixiv. */
const tagPath = (language: string, tag: string) =>
  `${language}/tags/${encodeURIComponent(tag)}/artworks`;

/**
 * A tag's entry in pixiv's dictionary, as pixiv's own code writes its address:
 * the Japanese one, as the tags are. Whether a tag has an entry is not known.
 */
const dictionaryLink = (tag: string) =>
  `https://dic.pixiv.net/a/${encodeURIComponent(tag)}`;

export function createBar({
  signedIn,
  share,
  overlay,
  onBookmark,
  onPlay,
  copyLink,
  onSettings,
}: {
  signedIn: boolean;
  /** The share button, after the link's copy. */
  share: HTMLElement;
  /** What covers the page: the tags close on a press elsewhere in it. */
  overlay: HTMLElement;
  onBookmark: () => void;
  onPlay: () => void;
  /** Copy the link of the image shown: whether that went through. */
  copyLink: () => Promise<boolean>;
  /** Open the preview's settings. */
  onSettings: () => void;
}): Bar {
  let known: Known | null = null;
  /** What the panel of tags shows: the work, and whether with its tags' English. */
  let drawn: string | null = null;
  let copied: ReturnType<typeof setTimeout> | undefined;

  const counter = h("span", { class: "pnx-lb-counter" });
  const pageInfo = h("span", { class: "pnx-lb-quiet" });
  const title = h("span", { class: "pnx-lb-title" });
  const artist = h("a", { class: "pnx-lb-artist" });
  const restricted = h("span", { class: "pnx-lb-pill pnx-lb-restricted" });
  const ai = h("span", { class: "pnx-lb-pill", title: "Made by an AI", text: "AI" });
  const size = h("span", { class: "pnx-lb-quiet pnx-lb-size" });
  // As pixiv marks a thumbnail of several images, and not as the work's own place is said.
  const imagesPlace = h("span");
  const images = h("span", { class: "pnx-lb-pill pnx-lb-images" }, [
    icon(Images),
    imagesPlace,
  ]);

  const heartCount = h("span");
  const heart = h(
    "button",
    {
      type: "button",
      class: "pnx-lb-btn pnx-lb-heart",
      title: "Bookmark (F)",
      "aria-label": "Bookmark",
      on: { click: onBookmark },
    },
    [icon(Heart), heartCount],
  );
  const play = h("button", {
    type: "button",
    class: "pnx-lb-btn",
    on: { click: onPlay },
  });
  const tagsCount = h("span", { class: "pnx-lb-quiet" });
  const tagsButton = h(
    "button",
    {
      type: "button",
      class: "pnx-lb-btn pnx-lb-tags-btn",
      title: "Tags (T)",
      "aria-expanded": "false",
      on: { click: () => tags.toggle() },
    },
    [icon(Tag), "Tags", tagsCount],
  );
  const panel = h("div", { class: "pnx-lb-tags", role: "tooltip", hidden: true });
  const open = h(
    "a",
    {
      class: "pnx-lb-btn",
      title: "Open artwork (Enter)",
      target: "_blank",
    },
    [icon(ExternalLink), "Open artwork"],
  );
  const copy = h(
    "button",
    {
      type: "button",
      class: "pnx-lb-btn pnx-lb-copy",
      title: "Copy link",
      "aria-label": "Copy link",
      on: { click: () => void copyClicked() },
    },
    icon(Copy),
  );
  // The way to turn the preview off, or slow it down, from where it opens by
  // itself (#97). A click of the owner's, never one a script of pixiv's makes.
  const gear = h(
    "button",
    {
      type: "button",
      class: "pnx-lb-btn pnx-lb-settings",
      title: "Preview settings",
      "aria-label": "Preview settings",
      on: {
        click: (event) => {
          if (event.isTrusted) onSettings();
        },
      },
    },
    icon(Gear),
  );
  const element = h("div", { class: "pnx-lb-bar" }, [
    h("div", { class: "pnx-lb-known" }, [
      counter,
      pageInfo,
      title,
      artist,
      restricted,
      ai,
      size,
      images,
    ]),
    h("div", { class: "pnx-lb-actions" }, [
      signedIn ? heart : null,
      play,
      tagsButton,
      open,
      h("div", { class: "pnx-lb-links" }, [copy, share, gear]),
    ]),
  ]);

  const tags = panelOver({
    button: tagsButton,
    panel,
    root: overlay,
    maxWidth: 36 * 16,
    onShow: () => {
      drawn = null;
      drawTags();
    },
  });

  function resetCopy() {
    clearTimeout(copied);
    copy.replaceChildren(icon(Copy));
    copy.classList.remove("pnx-active");
    copy.title = "Copy link";
  }

  async function copyClicked() {
    if (!(await copyLink())) return;
    clearTimeout(copied);
    copy.replaceChildren(icon(Check));
    copy.classList.add("pnx-active");
    copy.title = "Copied";
    copied = setTimeout(resetCopy, 1500);
  }

  /** A tag: a link to its search, its English in it, and its entry in pixiv's dictionary. */
  function tagLinks({ name, translation }: WorkTag) {
    const english = known?.translations ? translation : null;
    const entry = `${name} in pixiv's dictionary`;
    return h("span", { class: "pnx-lb-tag" }, [
      h(
        "a",
        {
          class: "pnx-lb-tag-search",
          href: tagPath(known?.language ?? "", name),
          // Whole, where a narrow window has no room for it.
          title: english ? `#${name} (${english})` : `#${name}`,
        },
        [
          h("span", { class: "pnx-lb-tag-name", text: `#${name}` }),
          ...(english
            ? [" ", h("span", { class: "pnx-lb-translation", text: english })]
            : []),
        ],
      ),
      h(
        "a",
        {
          class: "pnx-lb-dictionary",
          href: dictionaryLink(name),
          target: "_blank",
          rel: "noopener",
          title: entry,
          "aria-label": entry,
        },
        icon(BookOpen),
      ),
    ]);
  }

  function drawTags() {
    const work = known?.work;
    tagsCount.textContent = work ? String(work.tags.length) : "";
    if (panel.hidden) return;
    const of = `${work?.id ?? ""} ${known?.translations}`;
    if (drawn === of) return;
    drawn = of;
    panel.scrollTop = 0;
    const words = work ? "No tags." : "Loading tags…";
    panel.replaceChildren(
      ...(work?.tags.length
        ? work.tags.map(tagLinks)
        : [h("span", { class: "pnx-lb-quiet", text: words })]),
    );
    tags.position();
  }

  const put = (span: HTMLElement, words: string) => {
    span.hidden = !words;
    if (span.textContent !== words) span.textContent = words;
  };

  return {
    element,
    panel,
    tags,
    get href() {
      return open.href;
    },
    render(now) {
      // Another image has another link: that one is not copied yet.
      if (known?.href !== now.href || known.at !== now.at) resetCopy();
      known = now;
      const { work, picture } = now;
      put(counter, `${now.place} / ${now.places}`);
      put(pageInfo, now.page ? `Page ${now.page.toLocaleString()}` : "");
      put(title, work?.title ?? "");
      title.title = work?.title ?? "";
      put(artist, work?.userName ?? "");
      artist.title = work?.userName ?? "";
      if (work) artist.href = `${now.language}/users/${work.userId}`;
      put(restricted, RESTRICTED[work?.restrict ?? 0]);
      ai.hidden = !work?.ai;
      put(size, picture?.width ? `${picture.width}×${picture.height}` : "");
      const count = work?.count ?? 1;
      images.hidden = count < 2;
      put(imagesPlace, `${now.at + 1} / ${count}`);
      images.title = `Image ${now.at + 1} of ${count} (↑ and ↓)`;

      const { bookmark } = now;
      heart.setAttribute("aria-pressed", String(!!bookmark?.bookmarked));
      heartCount.textContent = bookmark ? bookmark.count.toLocaleString() : "";
      play.hidden = now.playing === null;
      const does = now.playing ? "Pause" : "Play";
      if (play.textContent !== does) {
        play.replaceChildren(icon(now.playing ? Pause : Play), does);
        play.title = `${does} (Space)`;
      }
      open.href = now.href;
      drawTags();
    },
  };
}
