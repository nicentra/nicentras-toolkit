// E-Hentai's pages as the tool reads them, built after the real markup
// (e-hentai.org, seen anonymously on 2026-12-20, and exhentai.org, seen
// signed in on 2027-01-01) with what the tool does not
// read left out, and a made-up gallery. The unit tests put them into
// happy-dom (`showPage`), and the browser tests' stand-in serves them at
// `https://e-hentai.org/` and `https://exhentai.org/` (`tests/e2e/e-hentai.ts`),
// so that both see the same page. ExHentai's pages are E-Hentai's, in its
// dark colours, but that it serves its torrents itself.

/** The two sites, by their hosts. */
export type EHentaiHost = "e-hentai.org" | "exhentai.org";

/** A made-up torrent: its file's name, and where the tracker has it. */
export type StandInTorrent = {
  readonly name: string;
  /** The gallery's number in its address. */
  readonly gid: number;
  readonly key: string;
  readonly hash: string;
  readonly posted: string;
  readonly size: string;
  readonly seeds: number;
  readonly peers: number;
  /** Whether it is of an older version of the gallery: "Outdated Torrents:". */
  readonly outdated?: true;
};

/** A made-up gallery: its number, its token, its title and its torrents. */
export type StandInGallery = {
  readonly gid: number;
  readonly token: string;
  readonly title: string;
  readonly torrents: readonly StandInTorrent[];
  /** When it was posted, in seconds, as the site's API writes it. */
  readonly posted?: string;
  /** Its first version, where it is an update of one. */
  readonly first?: { readonly gid: number; readonly token: string };
};

/** Who serves each site's torrents, and where (seen signed in, 2027-01-01). */
const SERVED = {
  "e-hentai.org": "https://ehtracker.org/get",
  "exhentai.org": "https://exhentai.org/torrent",
} as const satisfies Record<EHentaiHost, string>;

/** What the site puts into a signed-in account's link: its number, and a key of its own. */
export const ACCOUNT = "7654321-standinaccount";

/** The torrent's address, as a site's link has it in its `href`. */
export const hrefOf = (
  { gid, key, hash }: StandInTorrent,
  host: EHentaiHost = "e-hentai.org",
): string => `${SERVED[host]}/${gid}/${key}/${hash}.torrent`;

/** The torrent's address, as the link's `onclick` has it, which is where a click goes. */
export const addressOf = (
  { gid, key, hash }: StandInTorrent,
  host: EHentaiHost = "e-hentai.org",
): string => `${SERVED[host]}/${gid}/${key}/${ACCOUNT}/${hash}.torrent`;

const TITLE = "[Stand-in Circle (Made-up Artist)] A Gallery of the Tests [English]";

/** The made-up gallery the search finds, and whose torrents page there is. */
export const GALLERY = {
  gid: 1234567,
  token: "0a1b2c3d4e",
  title: TITLE,
  torrents: [
    {
      name: `${TITLE}.zip`,
      gid: 1234567,
      key: "standinkey0001",
      hash: "1".repeat(40),
      posted: "2026-12-20 12:00",
      size: "51.20 MiB",
      seeds: 3,
      peers: 1,
    },
    {
      name: `${TITLE}-1280x.zip`,
      gid: 1234567,
      key: "standinkey0002",
      hash: "2".repeat(40),
      posted: "2026-12-20 12:30",
      size: "14.06 MiB",
      seeds: 12,
      peers: 0,
    },
  ],
} as const satisfies StandInGallery;

/** The torrents of that gallery. */
export const TORRENTS = GALLERY.torrents;

const UPDATED_TITLE = "[Paper Crane] Landscapes Vol. 3";

/** The first version of the gallery below, which no list shows any more, posted on 2026-08-02. */
export const FIRST = {
  gid: 1300001,
  token: "4d5e6f7081",
  title: UPDATED_TITLE,
  torrents: [],
  posted: "1785661920",
} as const satisfies StandInGallery;

/**
 * A gallery that replaced an older one, as gallery 4445917 did (#103, seen
 * 2027-01-01): the addresses of its torrents, the newest one's too, have the
 * number of its first version.
 */
export const UPDATED = {
  gid: 1300002,
  token: "5e6f708192",
  title: UPDATED_TITLE,
  posted: "1798736520",
  first: { gid: FIRST.gid, token: FIRST.token },
  torrents: [
    {
      name: `${UPDATED_TITLE} (new).zip`,
      gid: 1300001,
      key: "standinkey0003",
      hash: "3a".repeat(20),
      posted: "2026-12-31 17:02",
      size: "348.9 MiB",
      seeds: 2,
      peers: 12,
    },
    {
      name: `${UPDATED_TITLE} (first).zip`,
      gid: 1300001,
      key: "standinkey0004",
      hash: "4b".repeat(20),
      posted: "2026-08-02 09:12",
      size: "321.3 MiB",
      seeds: 1,
      peers: 0,
      outdated: true,
    },
  ],
} as const satisfies StandInGallery;

const SINGLE_TITLE = "[Paper Crane] A Field Guide to Kites [English]";

/** A gallery with one torrent and no other: there is nothing to choose. */
export const SINGLE = {
  gid: 1300011,
  token: "66778899aa",
  title: SINGLE_TITLE,
  torrents: [
    {
      name: `${SINGLE_TITLE}.zip`,
      gid: 1300011,
      key: "standinkey0006",
      hash: "6d".repeat(20),
      posted: "2026-12-19 08:45",
      size: "88.4 MiB",
      seeds: 5,
      peers: 2,
    },
  ],
} as const satisfies StandInGallery;

const OLD_TITLE = "[Stand-in Studio] Train Stations of a Small Country";

/** A gallery whose torrents are all of an older version of it. */
export const OUTDATED = {
  gid: 1300005,
  token: "a1b2c3d4e5",
  title: OLD_TITLE,
  torrents: [
    {
      name: `${OLD_TITLE}.zip`,
      gid: 1300004,
      key: "standinkey0005",
      hash: "5c".repeat(20),
      posted: "2026-07-14 20:15",
      size: "310.4 MiB",
      seeds: 4,
      peers: 1,
      outdated: true,
    },
  ],
} as const satisfies StandInGallery;

/** A gallery without a torrent: its arrow is grey, and no link. */
export const WITHOUT = {
  gid: 1300007,
  token: "99887766aa",
  title: "[Example Inkwell] How to Draw Clouds [English]",
  torrents: [],
} as const satisfies StandInGallery;

/** A gallery whose title takes several lines in most views. */
export const LONG = {
  gid: 1300009,
  token: "1122334455",
  title:
    "[Example Inkwell] The Complete Maps of Places That Are Not, Drawn Again from Memory with Every Harbour, Lighthouse, Railway Station and Garden Named in the Margins, and an Index of the Roads between Them, Second Edition with Corrections, Volume One of Three [English] [Digital]",
  torrents: [],
} as const satisfies StandInGallery;

/** Every made-up gallery, in the list's order: what the API answers of, and the tracker has the torrents of. */
export const GALLERIES: readonly StandInGallery[] = [
  GALLERY,
  UPDATED,
  WITHOUT,
  OUTDATED,
  LONG,
  SINGLE,
];

/**
 * The made-up gallery's titles as the site's API gives them (`gdata`), with
 * HTML's character references in them, as the real API writes titles, and
 * characters that Windows refuses in a file name.
 */
export const API_TITLES = {
  title:
    "[Stand-in Circle (Made-up Artist)] A Gallery of the Tests: &quot;Part 1/2&quot; &amp; More? [English]",
  title_jpn:
    "[スタンドイン・サークル (架空の作家)] テストの画廊: &quot;第1/2部&quot; &amp; その他? &#x2605;&#39;",
} as const;

/** The Japanese title, its references decoded, which a torrent is named after. */
export const DECODED_TITLE_JPN =
  '[スタンドイン・サークル (架空の作家)] テストの画廊: "第1/2部" & その他? ★\'';

/** The site's API's answer to `gdata` of one gallery (`gdataAnswers`). */
export const gdataAnswer = (gid: number, token: string): string =>
  gdataAnswers([[gid, token]]);

/**
 * The site's API's answer to `gdata` of made-up galleries, in its real
 * shape (eh-real/api.json), its letters beyond ASCII and its slashes escaped
 * as the real one escapes them; or the API's own error where the token is
 * not the gallery's. Its `torrents` are all of the gallery's, the outdated
 * ones too. An update names its first version, in strings, and the one before
 * it, which here is the first one; a gallery that is none names neither.
 */
export function gdataAnswers(gidlist: readonly (readonly [number, string])[]): string {
  return JSON.stringify({ gmetadata: gidlist.map(metadataOf) })
    .replaceAll("/", "\\/")
    .replace(
      /[\u0080-\uffff]/g,
      (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
}

/** What the API says of one gallery. */
function metadataOf([gid, token]: readonly [number, string]) {
  const every: readonly StandInGallery[] = [...GALLERIES, FIRST];
  const found = every.find((one) => one.gid === gid && one.token === token);
  return found
    ? {
        gid,
        token,
        ...(found === GALLERY ? API_TITLES : { title: found.title, title_jpn: "" }),
        category: "Doujinshi",
        thumb: "https://ehgt.org/w/00/000/00000-standin.webp",
        uploader: "stand-in",
        posted: found.posted ?? "1797768000",
        ...(found.first && {
          parent_gid: String(found.first.gid),
          parent_key: found.first.token,
          first_gid: String(found.first.gid),
          first_key: found.first.token,
        }),
        filecount: "24",
        filesize: 53_687_091,
        expunged: false,
        rating: "4.50",
        torrentcount: String(found.torrents.length),
        torrents: found.torrents.map(({ hash, name }) => ({
          hash,
          added: "1797768000",
          name,
          tsize: "12345",
          fsize: "53687091",
        })),
        tags: ["language:english", "artist:made-up artist"],
      }
    : { gid, error: "Key missing, or incorrect key provided." };
}

/**
 * A made-up torrent: a small bencoded dictionary, whose file is `name`, as
 * the tracker serves one. It begins with "d", as every torrent does.
 */
export function torrentFile(name: string): Uint8Array<ArrayBuffer> {
  const text = (value: string) => `${new TextEncoder().encode(value).length}:${value}`;
  return new TextEncoder().encode(
    `d8:announce${text("https://ehtracker.org/stand-in/announce")}4:infod6:lengthi1024e4:name${text(name)}12:piece lengthi16384e6:pieces${text("p".repeat(20))}ee`,
  );
}

/** A made-up torrent of a folder, `name`, with `files` in it. */
export function torrentOfFolder(
  name: string,
  files: readonly string[],
): Uint8Array<ArrayBuffer> {
  const text = (value: string) => `${new TextEncoder().encode(value).length}:${value}`;
  const listed = files.map((file) => `d6:lengthi1024e4:pathl${text(file)}ee`).join("");
  return new TextEncoder().encode(
    `d8:announce${text("https://ehtracker.org/stand-in/announce")}4:infod5:filesl${listed}e4:name${text(name)}12:piece lengthi16384e6:pieces${text("p".repeat(20))}ee`,
  );
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The site's own script of the search: `search_presubmit` is the real one
 * (`ehg_index.c.js`), which disables an empty search field so that the
 * address has no empty `f_search`, without its part for the advanced
 * options, which the page leaves out.
 */
const SITE_SCRIPT = `<script type="text/javascript">
function popUp(URL,w,h) {
	window.open(URL,"_pu"+(Math.random()+"").replace(/0\\./,""),"toolbar=0,scrollbars=0,location=0,statusbar=0,menubar=0,resizable=0,width="+w+",height="+h+",left="+((screen.width-w)/2)+",top="+((screen.height-h)/2));
	return false;
}
function search_presubmit(){var a=document.getElementById("f_search");a.value||a.setAttribute("disabled",1);}
</script>`;

/**
 * The list in its views, by the real rules of the sites' style sheets, which
 * are the same but for the colours (`g.css` and `x.css`, 2027-01-01), as far
 * as they say where things stand; and a gallery's head, as it is remembered.
 */
const LIST_STYLE = `
  .itg a { text-decoration: none; }
  table.itg { max-width: 1180px; width: 99%; border-collapse: collapse; margin: 0 auto; padding: 3px; border: 2px ridge; font-size: 9pt; text-align: left; }
  table.itg > tbody > tr > th { font-weight: bold; padding: 3px 4px; }
  table.itg > tbody > tr:nth-child(odd) { background: #8881; }
  .glcut, .glthumb { visibility: hidden; position: absolute; }
  .glcat { padding: 0 1px 0 2px; }
  .gldown > img { width: 15px; height: 15px; }
  .gldown > img:not([onclick]) { opacity: 0.3; }
  .gldown img { width: 15px; height: 15px; }
  .cs, .cn { display: inline-block; text-align: center; vertical-align: middle; white-space: nowrap; font-size: 9pt; border-radius: 3px; background: #0bb6c6; color: #f1f1f1; letter-spacing: 1px; font-weight: bold; }
  .cs { height: 20px; line-height: 20px; }
  .itg .cs { width: 88px; }
  .cn { height: 35px; line-height: 35px; width: 108px; }
  .ir { width: 80px; height: 16px; background: linear-gradient(90deg, #d9a200 80%, #8886 80%); }
  .gt, .gtl { float: left; font-weight: bold; padding: 1px 4px; margin: 0 2px 5px 2px; position: relative; border-radius: 5px; border: 1px solid; }

  .gltc > tbody > tr > td, .glte > tbody > tr > td { position: relative; padding: 3px 4px; border: 1px solid #8884; }
  .gltm > tbody > tr > td { position: relative; padding: 2px 4px; }
  .gl1c { width: 110px; }
  .gl2c { width: 125px; }
  .gl2c > div:last-child { height: 45px; position: relative; }
  .gl2c > div:last-child > div:nth-child(1) { position: absolute; left: 7px; top: 0; white-space: nowrap; padding: 1px 4px; border: 2px groove transparent; }
  .gl2c > div:last-child > div:nth-child(2) { position: absolute; left: 9px; top: 24px; }
  .gl2c > div:last-child > div:nth-child(3) { position: absolute; left: 99px; top: 25px; height: 15px; width: 15px; }
  .gl3c > a > div { height: 20px; min-width: 200px; max-width: 780px; overflow: hidden; }
  .gl3c > a > div:nth-child(1) { margin: 0 0 0 3px; font-size: 12pt; line-height: 20px; }
  .gl3c > a > div:nth-child(2) { padding: 3px 0 2px 0; }
  .gl4c { width: 120px; position: relative; }
  .gl4c > div { width: 120px; text-align: center; position: absolute; }
  .gl4c > div:nth-child(1) { top: 8px; }
  .gl4c > div:nth-child(2) { top: 30px; font-size: 8pt; }

  .gl1m { width: 90px; }
  .gl2m { width: 110px; }
  .gl2m > div:last-child { white-space: nowrap; padding: 1px 4px; border: 2px groove transparent; }
  .gl3m > a > div { overflow: hidden; min-width: 200px; max-width: 698px; position: relative; z-index: 99; }
  .gl3m > a > div:first-child { height: 18px; line-height: 18px; font-size: 10pt; }
  .gl4m { width: 80px; }
  .gl5m { width: 100px; }
  .gl6m { padding: 0 5px !important; width: 15px; }
  .gl6m > div { height: 15px; width: 15px; }

  .gl1e { text-align: center; vertical-align: top; }
  .gl1e > div { overflow: hidden; border-radius: 5px; margin: 0 0 0 auto; border: 1px solid; background: #8883; }
  .gl1e > div > a > img, .gl3t > a > img { position: relative; }
  .gl2e { vertical-align: top; padding: 0 !important; }
  .gl2e > div { display: flex; flex-direction: row; align-items: stretch; }
  .gl3e { min-width: 124px; max-width: 124px; min-height: 175px; position: relative; }
  .gl3e > div { position: absolute; }
  .gl3e > div:nth-child(1) { left: 6px; top: 8px; }
  .gl3e > div:nth-child(2) { left: 5px; top: 56px; width: 102px; text-align: center; white-space: nowrap; padding: 1px 4px; border: 2px groove transparent; }
  .gl3e > div:nth-child(3) { left: 22px; top: 83px; }
  .gl3e > div:nth-child(4) { width: 120px; left: 3px; top: 110px; text-align: center; }
  .gl3e > div:nth-child(5) { width: 120px; left: 3px; top: 130px; text-align: center; font-size: 8pt; }
  .gl3e > div:nth-child(6) { left: 57px; top: 155px; height: 15px; width: 15px; }
  .gl4e > div { min-width: 200px; max-width: 898px; }
  .gl4e > div:nth-child(1) { overflow: hidden; min-height: 20px; max-height: 60px; line-height: 20px; margin: 6px 6px 4px 8px; font-size: 12pt; }
  .gl4e > div:nth-child(2) { padding: 4px 4px 4px 6px; }

  div.itg { width: 99%; margin: 0 auto; }
  .gld { display: flex; flex-wrap: wrap; align-items: stretch; border-left: 1px solid #8884; }
  .gl1t { min-height: 200px; padding-bottom: 2px; min-width: 267px; max-width: 267px; display: flex; flex-direction: column; border-right: 1px solid #8884; border-bottom: 1px solid #8884; }
  .gl3t { overflow: hidden; border-radius: 5px; margin: 3px auto 0; border: 1px solid; background: #8883; }
  .gl4t { overflow: hidden; min-height: 32px; max-height: 32px; line-height: 16px; margin: 6px 4px 0; font-size: 10pt; text-align: center; }
  .gl5t { height: 46px; margin: auto auto 0 auto; display: flex; flex-direction: row; justify-content: center; }
  .gl5t > div { position: relative; }
  .gl5t > div:nth-child(1) { min-width: 110px; max-width: 110px; padding-right: 10px; }
  .gl5t > div:nth-child(1) > div:nth-child(1) { position: absolute; top: 4px; left: 0; width: 110px; height: 18px; line-height: 18px; }
  .gl5t > div:nth-child(1) > div:nth-child(2) { position: absolute; top: 27px; left: 3px; width: 102px; text-align: center; white-space: nowrap; padding: 1px 0; border: 2px groove transparent; }
  .gl5t > div:nth-child(2) { min-width: 80px; max-width: 80px; }
  .gl5t > div:nth-child(2) > div:nth-child(1) { position: absolute; top: 5px; left: 0; }
  .gl5t > div:nth-child(2) > div:nth-child(2) { position: absolute; top: 29px; left: 0; width: 65px; text-align: center; }
  .gl5t > div:nth-child(2) > div:nth-child(3) { position: absolute; left: 65px; top: 28px; height: 15px; width: 15px; }

  .gm { display: flex; width: 98%; margin: 10px auto; padding: 10px 0; }
  #gd2 { flex: 1; }
  #gd2 h1 { margin: 3px; font-size: 12pt; }
  #gd5 { width: 170px; text-align: left; }
  #gd5 p { margin: 8px 4px; }`;

/** The few colours of each site that the tool takes from the page, and stands on. */
function style(host: EHentaiHost): string {
  // `ground` is the page's over the body's, as both sites' searches have it.
  const [background, text, field, ground] =
    host === "exhentai.org"
      ? ["#34353b", "#f1f1f1", "#43464e", "#4f535b"]
      : ["#e3e0d1", "#5c0d12", "#edebdf", "#edebdf"];
  return `<style>
  body { margin: 0; background: ${background}; color: ${text}; font: 8pt Arial, Helvetica, sans-serif; text-align: center; }
  a { color: ${text}; }
  input[type="text"], input[type="button"], input[type="submit"], select { background: ${field}; color: ${text}; border: 1px solid ${text}; border-radius: 3px; margin: 3px 1px; padding: 1px 3px; font-size: 9pt; }
  .ido { width: 98%; margin: 0 auto; }
  .ido, .stuffbox, .gm { background: ${ground}; }
${LIST_STYLE}
</style>`;
}

function page(host: EHentaiHost, title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<title>${escape(title)}</title>
${style(host)}
</head>
<body>
${SITE_SCRIPT}
${body}
</body></html>`;
}

/** The views of the list, as the site names them in its address (`inline_set=dm_l`): Minimal, Minimal+, Compact, Extended, Thumbnail. */
export const LIST_VIEWS = ["m", "p", "l", "e", "t"] as const;
export type ListView = (typeof LIST_VIEWS)[number];

const drawn = (svg: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${svg}</svg>`)}`;
const arrowIn = (colour: string) =>
  drawn(
    `<circle cx="8" cy="8" r="8" fill="${colour}"/><path d="M8 4v8M5 9l3 3 3-3" stroke="#fff" fill="none"/>`,
  );

/**
 * The galleries as the site lists them in a view, built after the real
 * markup (signed out, 2027-01-01): a table, or in Thumbnail a box of boxes.
 */
function listOf(host: EHentaiHost, view: ListView): string {
  const site = `https://${host}`;
  const row = ({ gid, token, title, torrents }: StandInGallery) => {
    const window = `${site}/gallerytorrents.php?gid=${gid}&amp;t=${token}`;
    const gallery = `${site}/g/${gid}/${token}/`;
    const arrow = `<div class="gldown">${
      torrents.length
        ? `<a href="${window}" onclick="return popUp('${window}', 610, 590)" rel="nofollow"><img src="${arrowIn("#4c9a00")}" alt="T" title="Show torrents"></a>`
        : `<img src="${arrowIn("#aaa")}" alt="T" title="No torrents available">`
    }</div>`;
    const category = (size: "cn" | "cs") => `<div class="${size} ct9">Non-H</div>`;
    const posted = `<div id="posted_${gid}">2026-12-20 12:00</div>`;
    const stars = `<div class="ir" style="opacity:1"></div>`;
    const pages = "<div>24 pages</div>";
    const uploader = `<div><a href="${site}/uploader/example">example</a></div>`;
    const name = `<div class="glink">${escape(title)}</div>`;
    const tags = (className: string) =>
      ["english", "artbook", "full color"]
        .map((tag) => `<div class="${className}" title="other:${tag}">${tag}</div>`)
        .join("");
    const picture = `<a href="${gallery}"><img style="height:354px;width:250px;top:-7px" alt="" src="${drawn("")}"></a>`;
    if (view === "t")
      return `<div class="gl1t"><a href="${gallery}"><div class="gl4t glname glink">${escape(title)}</div></a><div class="gl3t" style="height:340px;width:250px">${picture}</div><div class="gl5t"><div>${category("cs")}${posted}</div><div>${stars}${pages}${arrow}</div></div></div>`;
    if (view === "e")
      return `<tr><td class="gl1e" style="width:250px"><div style="height:340px;width:250px">${picture}</div></td><td class="gl2e"><div><div class="gl3e">${category("cn")}${posted}${stars}${uploader}${pages}${arrow}</div><a href="${gallery}"><div class="gl4e glname" style="min-height:348px">${name}<div><table><tbody><tr><td class="tc">other:</td><td>${tags("gtl")}</td></tr></tbody></table></div></div></a></div></td></tr>`;
    if (view === "l")
      return `<tr><td class="gl1c glcat">${category("cn")}</td><td class="gl2c"><div class="glcut"></div><div class="glthumb"></div><div>${posted}${stars}${arrow}</div></td><td class="gl3c glname"><a href="${gallery}">${name}<div>${tags("gt")}</div></a></td><td class="gl4c glhide">${uploader}${pages}</td></tr>`;
    return `<tr><td class="gl1m glcat">${category("cs")}</td><td class="gl2m"><div class="glcut"></div><div class="glthumb"></div>${posted}</td><td class="gl6m">${arrow}</td><td class="gl3m glname"><a href="${gallery}">${name}</a></td><td class="gl4m">${stars}</td><td class="gl5m glhide">${uploader}</td></tr>`;
  };
  const rows = GALLERIES.map(row).join("");
  if (view === "t") return `<div class="itg gld">${rows}</div>`;
  const [name, heads] = {
    m: ["gltm", ["", "Published", "", "Title", "", "Uploader"]],
    p: ["gltm", ["", "Published", "", "Title", "", "Uploader"]],
    l: ["gltc", ["", "Published", "Title", "Uploader"]],
    e: ["glte", []],
  }[view] as [string, string[]];
  const head = heads.length
    ? `<tr>${heads.map((words) => `<th>${words}</th>`).join("")}</tr>`
    : "";
  return `<table class="itg ${name}"><tbody>${head}${rows}</tbody></table>`;
}

/** The search page, `/?f_search=…`: the form, what it found, and a link to the next page. */
export function searchPage({
  host = "e-hentai.org",
  query = "",
  view = "l",
  search = true,
}: {
  host?: EHentaiHost;
  query?: string;
  view?: ListView;
  /** Whether the page has the search, which a page such as the popular ones' has not. */
  search?: boolean;
} = {}): string {
  const site = `https://${host}`;
  const next = `${site}/?f_search=${encodeURIComponent(query)}&amp;next=${GALLERY.gid}`;
  return page(
    host,
    "E-Hentai Galleries - The Free Hentai Doujinshi, Manga and Image Gallery System",
    `<div class="ido">
${
  search
    ? `<div id="toppane">
<h1 class="ih">E-Hentai Galleries: The Free Hentai Doujinshi, Manga and Image Gallery System</h1><div id="searchbox" class="idi"><form action="${site}/" method="get" style="margin:0px; padding:0px"><input type="hidden" id="f_cats" name="f_cats" value="0" disabled="disabled"><div><input type="text" id="f_search" name="f_search" placeholder="Search Keywords" value="${escape(query)}" size="90" maxlength="200"><input type="submit" value="Search" onclick="search_presubmit()"><input type="button" value="Clear" onclick="top.location.href='${site}/'; return false"></div></form></div>
</div>`
    : ""
}
<div class="searchtext"><p>Found ${GALLERIES.length} results. </p></div>
${listOf(host, view)}
<div class="searchnav"><div><a id="dnext" href="${next}">Next &gt;</a></div></div>
</div>`,
  );
}

/** A gallery's torrents page, `/gallerytorrents.php?gid=…&t=…`: a form of each torrent. */
export function torrentsPage({
  host = "e-hentai.org",
  gallery = GALLERY,
}: { host?: EHentaiHost; gallery?: StandInGallery } = {}): string {
  const action = `https://${host}/gallerytorrents.php?gid=${gallery.gid}&amp;t=${gallery.token}`;
  const form = (torrent: StandInTorrent, at: number) => {
    return `<form method="post" action="${action}">
<div style="margin:10px 5px; padding:3px; border:1px solid #C7B5A3">
<input type="hidden" name="gtid" value="${1000 + at}">
<table style="width:99%"><tbody>
<tr><td style="width:180px"><span style="font-weight:bold">Posted:</span> <span${torrent.outdated ? ' style="color:red"' : ""}>${torrent.posted}</span></td><td style="width:150px"><span style="font-weight:bold">Size:</span> ${torrent.size}</td><td></td><td style="width:80px"><span style="font-weight:bold">Seeds:</span> ${torrent.seeds}</td><td style="width:80px"><span style="font-weight:bold">Peers:</span> ${torrent.peers}</td><td style="width:100px; text-align:center"><span style="font-weight:bold">Downloads:</span> 9</td></tr>
<tr><td colspan="5"><span style="font-weight:bold">Uploader:</span> stand-in</td><td rowspan="2" style="width:100px; text-align:center"><input type="submit" name="torrent_info" value="Information" style="width:80px"></td></tr>
<tr><td colspan="5"> &nbsp; <a href="${hrefOf(torrent, host)}" onclick="document.location='${addressOf(torrent, host)}'; return false">${escape(torrent.name)}</a></td></tr>
</tbody></table>
</div>
</form>`;
  };
  const current = gallery.torrents.filter((torrent) => !torrent.outdated);
  const outdated = gallery.torrents.filter((torrent) => torrent.outdated);
  const forms = !gallery.torrents.length
    ? `<p style="font-style:italic; text-align:center; padding:10px">There are no torrents for this gallery.</p>`
    : [
        current.map(form).join("\n"),
        outdated.length
          ? `<p style="font-weight:bold; text-align:center">Outdated Torrents:</p>\n${outdated.map((torrent, at) => form(torrent, current.length + at)).join("\n")}`
          : "",
      ].join("");
  return page(
    host,
    `Torrents for ${gallery.title} - E-Hentai Galleries`,
    `<div class="stuffbox" style="width:584px; height:554px; margin:3px auto; text-align:left; padding:8px; font-size:8pt">
<div id="torrentinfo" style="height:535px; width:100%; overflow:auto">
<div style="height:450px; overflow:auto; margin:auto">
<h1 style="font-size:10pt; font-weight:bold; margin:3px; text-align:center">${escape(gallery.title)}</h1>
${forms}
</div>
</div>
<div style="text-align:center; margin-top:5px"><a href="#" onclick="window.close(); return false">Close Window</a></div></div>`,
  );
}

/** A gallery's page, `/g/<gid>/<token>/`: its title, and the links at the right of its head. */
export function galleryPage({
  host = "e-hentai.org",
  gallery = GALLERY,
}: { host?: EHentaiHost; gallery?: StandInGallery } = {}): string {
  const { gid, token, title, torrents } = gallery;
  const site = `https://${host}`;
  const link = (className: string, attributes: string, words: string) =>
    `<p class="${className}"><img src="${drawn('<path d="M4 2l8 6-8 6z"/>')}" width="8" alt=""> <a ${attributes}>${words}</a></p>`;
  const opens = (address: string, size: string) =>
    `href="#" onclick="return popUp('${site}/${address}',${size})"`;
  return page(
    host,
    `${title} - E-Hentai Galleries`,
    `<div class="gm"><div id="gd2"><h1 id="gn">${escape(title)}</h1></div><div id="gd5">${[
      link(
        "g3 gsp",
        `href="${site}/g/${gid}/${token}/?report=select"`,
        "Report Gallery",
      ),
      link(
        "g2 gsp",
        opens(`archiver.php?gid=${gid}&amp;token=${token}`, "480,320"),
        "Archive Download",
      ),
      link(
        "g2",
        opens(`gallerytorrents.php?gid=${gid}&amp;t=${token}`, "610,590"),
        `Torrent Download (${torrents.length})`,
      ),
      link(
        "g2 gsp",
        `href="${site}/g/${gid}/${token}/?act=expunge"`,
        "Petition to Expunge",
      ),
    ].join("")}</div></div>`,
  );
}

/** A page of the site where the tool does nothing: one that has no gallery. */
export function newsPage({
  host = "e-hentai.org",
}: { host?: EHentaiHost } = {}): string {
  return page(host, "E-Hentai News", '<div class="ido"><h1>News</h1></div>');
}
