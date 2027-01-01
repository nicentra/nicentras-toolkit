// The preview in Danbooru's page: its data, its lightbox, what opens it, and
// the hand-over from the page before, as the user script starts them.
import { canonicalQuery, type User } from "../../query";
import type { SavedSearch, Settings } from "../../settings";
import type { Follows, LinkHosts } from "../../source";
import { type Ask, api } from "./api";
import { createArtistStore } from "./artist-store";
import { createLightbox, type Lightbox, visibleArticles } from "./lightbox";
import { createPagination, takeHandOff } from "./pages";
import { createPostStore } from "./post-store";
import { createShareButton, type ShareButton } from "./share-button";
import { initTriggers, type Triggers } from "./triggers";

export type Preview = { lightbox: Lightbox; triggers: Triggers; share: ShareButton };

export function startPreview({
  user,
  kept,
  keep,
  onSaved,
  ask = api,
  navigate,
  linkHosts = () => ({ x: "x.com", pixiv: "www.pixiv.net" }),
  follows = () => ({ x: true, pixiv: true }),
  askShare,
  signal,
}: {
  user: User;
  /** The settings as they are now, which the caller keeps current. */
  kept: Settings;
  /** Keep a change the preview makes: the sound, the volume, the gallery mode. */
  keep: (values: Partial<Settings>) => void;
  /** Told of the saved searches once one was saved from the preview. */
  onSaved: (list: SavedSearch[]) => void;
  ask?: Ask;
  /** Go to another page of the site: a test's stand-in for the browser's. */
  navigate?: (url: string) => void;
  /** Twitter nHanced's and Pixiv nHanced's addresses of a link, as they are now, which a share copies. */
  linkHosts?: () => LinkHosts;
  /** Whether each of them follows as it shares, as they are now, which the share button says. */
  follows?: () => Follows;
  /** Ask the background script to share a source: its port, or a test's. */
  askShare?: Parameters<typeof createShareButton>[0]["ask"];
  /** Takes the preview's listeners on the page away once it is aborted: a test's. */
  signal?: AbortSignal;
}): Preview {
  const store = createPostStore({ user, ask });
  const pagination = createPagination({ ask });
  const share = createShareButton({ linkHosts, follows, ask: askShare });
  let triggers: Triggers | null = null;
  const lightbox = createLightbox({
    user,
    store,
    artists: createArtistStore({ ask }),
    saving: {
      searches: () => kept.savedSearches,
      canonical: (query) => canonicalQuery(query, user),
      onSaved,
    },
    pagination,
    kept,
    keep,
    onClosed: () => triggers?.suppressUnderPointer(),
    navigate,
    share,
    signal,
  });
  triggers = initTriggers({ kept, lightbox: () => lightbox, store, keep, signal });

  // The page before handed over to this one: the preview opens again here,
  // once Danbooru's own handlers have run (they hide what is blacklisted).
  const at = takeHandOff();
  if (at) {
    setTimeout(() => {
      const articles = visibleArticles();
      const article = at === "last" ? articles.at(-1) : articles[0];
      if (article) lightbox.open(article);
    }, 0);
  }
  return { lightbox, triggers, share };
}
