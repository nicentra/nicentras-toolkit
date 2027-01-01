// E-Hentai's pages as the tool reads them, built after the real markup
// (e-hentai.org, seen anonymously on 2026-12-20) with what the tool does not
// read left out, and a made-up gallery. The unit tests put them into
// happy-dom (`showPage`), and the browser tests' stand-in serves them at
// `https://e-hentai.org/` and `https://exhentai.org/` (`tests/e2e/e-hentai.ts`),
// so that both see the same page. ExHentai's pages are E-Hentai's, in its
// dark colours.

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

/** The torrent's address, as the site links it. */
export const addressOf = ({ gid, key, hash }: StandInTorrent): string =>
  `https://ehtracker.org/get/${gid}/${key}/${hash}.torrent`;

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
 * The list in its views, and a gallery's head: Compact as measured in a
 * picture of the real one (2027-01-01), and the others as they are remembered,
 * but for what of the site's style sheet the tool has to get past: in Minimal,
 * the arrow's cell with its width and its `!important`, and the title above
 * what else is in its cell.
 */
const LIST_STYLE = `
  .itg { box-sizing: border-box; width: 100%; margin: 10px auto; }
  table.itg { border: 2px solid; border-collapse: collapse; }
  .itg a { text-decoration: none; }
  .itg th { padding: 3px 4px; text-align: left; }
  .itg > tbody > tr > td { padding: 2px 4px; border-top: 1px solid #8884; }
  .itg > tbody > tr:nth-child(odd) > td { background: #8881; }
  .glthumb, .glcut { display: none; }
  .cn, .cs { width: 100px; margin: auto; border-radius: 3px; background: #0bb6c6; color: #fff; font-weight: bold; line-height: 20px; }
  .cn { line-height: 35px; }
  .ir { display: inline-block; width: 80px; height: 16px; background: linear-gradient(90deg, #d9a200 80%, #8886 80%); }
  .gldown { display: inline-block; width: 16px; height: 16px; margin-left: 8px; }
  .gldown img { width: 16px; height: 16px; }
  .glink { font-size: 11pt; }
  .glname { text-align: left; }
  .gt, .gtl { display: inline-block; margin: 2px 4px 2px 0; padding: 0 4px; border: 1px solid; border-radius: 5px; font-weight: bold; }
  .gl2c { width: 125px; line-height: 20px; }
  .gl6m { width: 15px; padding: 0 5px !important; }
  .gl6m .gldown { width: 15px; height: 15px; margin: 0; }
  .gl3m > a > div { position: relative; z-index: 99; }
  .gltm .glink { max-height: 17px; overflow: hidden; }
  .gltm td { white-space: nowrap; }
  .gltm .gl3m { width: 100%; white-space: normal; }
  .gl1e > div, .gl3t { position: relative; overflow: hidden; margin: auto; background: #8883; }
  .gl2e > div { display: flex; text-align: left; }
  .gl3e { width: 120px; flex-shrink: 0; text-align: center; }
  .gl3e > div { margin: 0 auto 8px; }
  .gl3e > .gldown { display: block; }
  .gl4e { padding-left: 12px; }
  .gld { display: grid; grid-template-columns: repeat(4, 1fr); }
  .gl1t { padding: 4px 0; border: 1px solid #8884; }
  .gl4t { height: 34px; overflow: hidden; text-align: center; }
  .gl5t { width: 250px; margin: 4px auto; }
  .gl5t > div { display: flex; justify-content: space-between; align-items: center; margin-top: 4px; }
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
    const address = addressOf(torrent);
    return `<form method="post" action="${action}">
<div style="margin:10px 5px; padding:3px; border:1px solid #C7B5A3">
<input type="hidden" name="gtid" value="${1000 + at}">
<table style="width:99%"><tbody>
<tr><td style="width:180px"><span style="font-weight:bold">Posted:</span> <span${torrent.outdated ? ' style="color:red"' : ""}>${torrent.posted}</span></td><td style="width:150px"><span style="font-weight:bold">Size:</span> ${torrent.size}</td><td></td><td style="width:80px"><span style="font-weight:bold">Seeds:</span> ${torrent.seeds}</td><td style="width:80px"><span style="font-weight:bold">Peers:</span> ${torrent.peers}</td><td style="width:100px; text-align:center"><span style="font-weight:bold">Downloads:</span> 9</td></tr>
<tr><td colspan="5"><span style="font-weight:bold">Uploader:</span> stand-in</td><td rowspan="2" style="width:100px; text-align:center"><input type="submit" name="torrent_info" value="Information" style="width:80px"></td></tr>
<tr><td colspan="5"> &nbsp; <a href="${address}" onclick="document.location='${address}'; return false">${escape(torrent.name)}</a></td></tr>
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
