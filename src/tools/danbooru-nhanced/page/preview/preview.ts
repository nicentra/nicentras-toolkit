// The preview in Danbooru's page: its data, its lightbox, what opens it, and
// the hand-over from the page before, as the user script starts them.
import type { LinkHost } from "../../../twitter-nhanced/link";
import type { User } from "../../query";
import type { Settings } from "../../settings";
import { type Ask, api } from "./api";
import { createLightbox, type Lightbox, visibleArticles } from "./lightbox";
import { createPagination, takeHandOff } from "./pages";
import { createPostStore } from "./post-store";
import { createShareButton } from "./share-button";
import { initTriggers, type Triggers } from "./triggers";

export type Preview = { lightbox: Lightbox; triggers: Triggers };

export function startPreview({
  user,
  kept,
  keep,
  ask = api,
  navigate,
  linkHost = () => "x.com",
  askShare,
  signal,
}: {
  user: User;
  /** The settings as they are now, which the caller keeps current. */
  kept: Settings;
  /** Keep a change the preview makes: the sound, the volume, the gallery mode. */
  keep: (values: Partial<Settings>) => void;
  ask?: Ask;
  /** Go to another page of the site: a test's stand-in for the browser's. */
  navigate?: (url: string) => void;
  /** Twitter nHanced's address of a link to X, as it is now, which a share copies. */
  linkHost?: () => LinkHost;
  /** Ask the background script to share a source: its port, or a test's. */
  askShare?: Parameters<typeof createShareButton>[0]["ask"];
  /** Takes the preview's listeners on the page away once it is aborted: a test's. */
  signal?: AbortSignal;
}): Preview {
  const store = createPostStore({ user, ask });
  const pagination = createPagination({ ask });
  let triggers: Triggers | null = null;
  const lightbox = createLightbox({
    user,
    store,
    pagination,
    kept,
    keep,
    onClosed: () => triggers?.suppressUnderPointer(),
    navigate,
    share: createShareButton({ linkHost, ask: askShare }),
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
  return { lightbox, triggers };
}
