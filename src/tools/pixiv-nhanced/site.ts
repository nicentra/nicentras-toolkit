// Where the tool runs: pixiv, and its page of the options page.

/** pixiv's origin. The content script's `matches` are on it. */
export const SITE = "https://www.pixiv.net";

/**
 * The leave to run there, as Firefox grants it and the owner can withdraw it:
 * the content script's, and the background script's for asking pixiv whether
 * a work is bookmarked, for Danbooru nHanced's preview (#81).
 */
export const SITE_ORIGINS = [`${SITE}/*`];

/** The tool's page of the options page: the address's fragment, `options.html#<SECTION>`. */
export const SECTION = "pixiv-nhanced";

/** The preview's group on it, which the preview's gear opens (`PreviewSettings.tsx`). */
export const PREVIEW_SECTION = `${SECTION}/preview`;
