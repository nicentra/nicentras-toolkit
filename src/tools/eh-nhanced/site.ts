// Where the tool runs: E-Hentai and ExHentai, which the user script treats
// alike, the site's API, and the tool's page of the options page.

/** The sites' origins. The content script's `matches` are on them. */
export const SITES = ["https://e-hentai.org", "https://exhentai.org"] as const;

/** The leave to run there, as Firefox grants it and the owner can withdraw it. */
export const SITE_ORIGINS = SITES.map((site) => `${site}/*`);

/** The site's API, which the background script asks for the tags it suggests. */
export const API = "https://api.e-hentai.org/api.php";

/** The leave to reach the API, a host permission of the manifest. */
const API_ORIGINS = ["https://api.e-hentai.org/*"];

/**
 * The leave to download from the tracker, which serves E-Hentai's torrents, a
 * host permission of the manifest. ExHentai serves its own, under the leave
 * the content script has there.
 */
const TRACKER_ORIGINS = ["https://ehtracker.org/*"];

/**
 * Where the tool needs Firefox's leave: the two sites, the API that suggests
 * artists and gives a gallery's title, and the tracker the torrents are
 * downloaded from.
 */
export const ORIGINS = [...SITE_ORIGINS, ...API_ORIGINS, ...TRACKER_ORIGINS];

/** The tool's page of the options page: the address's fragment, `options.html#<SECTION>`. */
export const SECTION = "eh-nhanced";

/** The page of a gallery's torrents, where the tool sends a torrent to Transmission. */
export const TORRENTS_PAGE = "/gallerytorrents.php";
