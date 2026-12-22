// Where the tool runs: X, and its page of the options page.

/** X's origin. The content script's `matches` are on it; `twitter.com` sends one on to it. */
export const SITE = "https://x.com";

/** The leave to run there, as Firefox grants it and the owner can withdraw it. */
export const SITE_ORIGINS = [`${SITE}/*`];

/** The tool's page of the options page: the address's fragment, `options.html#<SECTION>`. */
export const SECTION = "twitter-nhanced";
