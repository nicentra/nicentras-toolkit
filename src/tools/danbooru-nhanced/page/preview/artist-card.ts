// The card of the artist over the preview's bar (#110), which opens as the
// tags do: while the pointer is on an artist's name, of that one, or pinned
// by C, of every artist of the post. It has their names, their own pages as
// Danbooru keeps them, a search of their posts, and that search saved.
import { Bookmark, ExternalLink, Search } from "lucide";
import { panelOver } from "@/page/panel";
import type { SavedSearch } from "../../settings";
import { shownName } from "../../settings";
import { h, icon } from "../h";
import { openSaveDialog } from "../save-dialog";
import { type Account, accountsOf, otherNamesOf, spaced } from "./artist";
import type { ArtistStore, Known } from "./artist-store";

/** What the card has to do with the saved searches. */
export type Saving = {
  /** The searches saved now. */
  searches: () => readonly SavedSearch[];
  /** A query as searches are compared. */
  canonical: (query: string) => string;
  onSaved: (list: SavedSearch[]) => void;
};

export type ArtistCard = {
  /** The card, which the preview puts into its root. */
  readonly panel: HTMLElement;
  readonly isOpen: boolean;
  /** Pin it, of every artist of the post, or close it where it is pinned. */
  toggle(): void;
  hide(): void;
  position(): void;
  /** The artists of the post shown, by their tags: null while the post is not read yet. */
  turnTo(post: number, artists: readonly string[] | null): void;
};

/** How wide the card is, in px, whatever is in it: as it waits, too. */
const WIDTH = 400;

/** How far above the names it stands, in px: clear of the bar, as they are lower than its buttons. */
const GAP = 20;

export function createArtistCard({
  names,
  root,
  store,
  saving,
  onShow,
}: {
  /** What holds the artists' names in the bar, which the card fills. */
  names: HTMLElement;
  /** What both are in, which covers the window. */
  root: HTMLElement;
  store: ArtistStore;
  saving: Saving;
  /** Told as it opens, so that what it is never open with closes. */
  onShow: () => void;
}): ArtistCard {
  const panel = h("div", {
    class: "dbx-lb-card",
    role: "group",
    "aria-label": "Artist",
    hidden: true,
  });
  root.append(panel);

  let post: number | null = null;
  let artists: readonly string[] | null = null;
  /** The name the pointer opened it on. */
  let pointed: HTMLElement | null = null;
  /** The name it was opened on, until the pointer leaves it: closed there, it stays closed. */
  let under: HTMLElement | null = null;

  const over = panelOver({
    over: () => (!over.isPinned && pointed) || names,
    edge: "left",
    gap: GAP,
    panel,
    root,
    maxWidth: WIDTH,
    onShow: () => {
      onShow();
      panel.scrollTop = 0;
      ask();
    },
  });

  /** The artists the card is of: the one pointed at, or every one once it is pinned. */
  const shown = (): readonly string[] | null => {
    const name = pointed?.dataset.artist;
    return !over.isPinned && name !== undefined ? [name] : artists;
  };

  /** Show what is known of them, and ask for what is not. */
  function ask() {
    const wanted = shown();
    if (wanted?.length)
      void store.ensure(wanted).then(() => {
        if (over.isOpen) fill();
      });
    fill();
  }

  function fill() {
    const wanted = shown();
    panel.replaceChildren(
      ...(wanted?.length
        ? wanted.map(section)
        : [
            h("p", {
              class: "dbx-lb-card-note",
              role: "status",
              text: wanted ? "This post has no artist’s tag." : "Loading the post…",
            }),
          ]),
    );
    over.position();
  }

  function section(name: string): HTMLElement {
    const known = store.get(name);
    return h("section", { class: "dbx-lb-card-artist" }, [
      h("h3", { class: "dbx-lb-card-name", text: spaced(name) }),
      ...about(known),
      h("div", { class: "dbx-lb-card-foot" }, [allPosts(name, known), saved(name)]),
    ]);
  }

  const note = (text: string) =>
    h("p", { class: "dbx-lb-card-note", role: "status", text });

  function about(known: Known): (HTMLElement | null)[] {
    if (known.state === "asking") return [note("Asking Danbooru for their pages…")];
    if (known.state === "failed")
      return [note("Danbooru did not say. Open the card again to ask once more.")];
    if (known.state === "none") return [note("Danbooru has no entry of this artist.")];
    const { artist } = known;
    const others = otherNamesOf(artist).join(", ");
    const accounts = accountsOf(artist.urls);
    return [
      others
        ? h("p", {
            class: "dbx-lb-card-others",
            title: others,
            text: `also ${others}`,
          })
        : null,
      artist.isBanned ? note("This artist is banned on Danbooru.") : null,
      artist.isDeleted ? note("Danbooru has deleted its entry of this artist.") : null,
      accounts.length
        ? h("ul", { class: "dbx-lb-card-pages" }, accounts.map(account))
        : note("Danbooru knows no page of theirs."),
    ];
  }

  const account = ({ site, name, url, isActive }: Account) =>
    h("li", {}, [
      h("span", { class: "dbx-lb-card-site", title: site, text: site }),
      isActive
        ? h(
            "a",
            { href: url, target: "_blank", rel: "noopener noreferrer", title: url },
            [h("span", { text: name }), icon(ExternalLink)],
          )
        : h("span", { class: "dbx-lb-card-closed", text: `${name}: closed` }),
    ]);

  function allPosts(name: string, known: Known) {
    const count = known.state === "entry" ? known.artist.postCount : null;
    const words =
      count === null || count < 1
        ? "All posts"
        : count === 1
          ? "The one post"
          : `All ${count.toLocaleString("en")} posts`;
    return h(
      "a",
      { class: "dbx-lb-btn", href: `/posts?tags=${encodeURIComponent(name)}` },
      [icon(Search), words],
    );
  }

  function saved(name: string) {
    const query = saving.canonical(name);
    const search = saving
      .searches()
      .find((one) => saving.canonical(one.query) === query);
    if (search)
      return h("span", { class: "dbx-lb-card-saved" }, [
        icon(Bookmark),
        h("span", {
          text:
            shownName(search).trim() === query
              ? "Saved already"
              : `Saved as “${shownName(search)}”`,
        }),
      ]);
    return h(
      "button",
      {
        type: "button",
        class: "dbx-lb-btn",
        on: {
          click: () =>
            openSaveDialog({
              query,
              searches: saving.searches(),
              onSaved: (list) => {
                saving.onSaved(list);
                if (over.isOpen) fill();
              },
            }),
        },
      },
      [icon(Bookmark), "Save this search"],
    );
  }

  /**
   * Open it at a name as the pointer moves on it. It goes by the pointer's
   * moves, not by its entering: as another post comes with its own names
   * under a pointer that rests, Firefox says that it entered them.
   */
  function point(link: HTMLElement) {
    if (over.isPinned || (under === link && !over.isOpen)) return;
    const other = pointed !== link;
    pointed = link;
    under = link;
    if (over.isOpen && other) ask();
    over.show();
  }

  const nameOf = (artist: string) => {
    const link = h("a", {
      href: `/posts?tags=${encodeURIComponent(artist)}`,
      dataset: { artist },
      text: spaced(artist),
    });
    link.addEventListener("pointermove", (event) => {
      if (event.pointerType === "mouse") point(link);
    });
    link.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "mouse") return;
      under = null;
      over.leave();
    });
    return link;
  };

  return {
    panel,
    get isOpen() {
      return over.isOpen;
    },
    toggle() {
      const wasOpen = over.isOpen;
      over.toggle();
      // Opened by the pointer on one of them, it is of them all once pinned.
      if (wasOpen && over.isOpen) {
        panel.scrollTop = 0;
        ask();
      }
    },
    hide: () => over.hide(),
    position: () => over.position(),
    turnTo(id, now) {
      if (id !== post) {
        pointed = null;
        if (!over.isPinned) over.hide();
      } else if (artists?.join(" ") === now?.join(" ")) return;
      // The names are drawn anew only where they change, so that one under
      // the pointer stays.
      post = id;
      artists = now;
      names.replaceChildren(...(now ?? []).map(nameOf));
      if (!over.isOpen) return;
      panel.scrollTop = 0;
      ask();
    },
  };
}
