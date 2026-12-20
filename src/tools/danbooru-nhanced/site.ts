// Where the tool runs: Danbooru, and its section of the options page.

/** Danbooru's origin. The content script's `matches` are all on it. */
export const SITE = "https://danbooru.donmai.us";

/** The leave to run there, as Firefox grants it and the owner can withdraw it. */
export const SITE_ORIGINS = [`${SITE}/*`];

/** The tool's section of the options page: its heading's id, and the address's fragment. */
export const SECTION = "danbooru-nhanced";
