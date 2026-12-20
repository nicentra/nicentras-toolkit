// Where the tool runs: E-Hentai and ExHentai, which the user script treats
// alike, the site's API, and the tool's section of the options page.

/** The sites' origins. The content script's `matches` are on them. */
export const SITES = ["https://e-hentai.org", "https://exhentai.org"] as const;

/** The leave to run there, as Firefox grants it and the owner can withdraw it. */
export const SITE_ORIGINS = SITES.map((site) => `${site}/*`);

/** The site's API, which the background script asks for the tags it suggests. */
export const API = "https://api.e-hentai.org/api.php";

/** The leave to reach the API, a host permission of the manifest. */
export const API_ORIGINS = ["https://api.e-hentai.org/*"];

/** The tool's section of the options page: its heading's id, and the address's fragment. */
export const SECTION = "eh-nhanced";

/** The page of a gallery's torrents, where the tool shows its gear alone (#48 adds its buttons). */
export const TORRENTS_PAGE = "/gallerytorrents.php";
