// Where the tool runs: Danbooru, and its page of the options page.

/** Danbooru's origin. The content script's `matches` are all on it. */
export const SITE = "https://danbooru.donmai.us";

/** The leave to run there, as Firefox grants it and the owner can withdraw it. */
export const SITE_ORIGINS = [`${SITE}/*`];

/** The tool's page of the options page: the address's fragment, `options.html#<SECTION>`. */
export const SECTION = "danbooru-nhanced";
