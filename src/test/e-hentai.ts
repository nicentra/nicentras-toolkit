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
  /** Whether it is of an older version of the gallery: "Outdated Torrents:". */
  readonly outdated?: true;
};

/** A made-up gallery: its number, its token, its title and its torrents. */
export type StandInGallery = {
  readonly gid: number;
  readonly token: string;
  readonly title: string;
  readonly torrents: readonly StandInTorrent[];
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
    { name: `${TITLE}.zip`, gid: 1234567, key: "standinkey0001", hash: "1".repeat(40) },
    {
      name: `${TITLE}-1280x.zip`,
      gid: 1234567,
      key: "standinkey0002",
      hash: "2".repeat(40),
    },
  ],
} as const satisfies StandInGallery;

/** The torrents of that gallery. */
export const TORRENTS = GALLERY.torrents;

const UPDATED_TITLE = "[Paper Crane] Landscapes Vol. 3";

/**
 * A gallery that replaced an older one, as gallery 4445917 did (#103, seen
 * 2027-01-01): the addresses of its torrents, the newest one's too, have the
 * number of its first version.
 */
export const UPDATED = {
  gid: 1300002,
  token: "5e6f708192",
  title: UPDATED_TITLE,
  torrents: [
    {
      name: `${UPDATED_TITLE} (new).zip`,
      gid: 1300001,
      key: "standinkey0003",
      hash: "3a".repeat(20),
    },
    {
      name: `${UPDATED_TITLE} (first).zip`,
      gid: 1300001,
      key: "standinkey0004",
      hash: "4b".repeat(20),
      outdated: true,
    },
  ],
} as const satisfies StandInGallery;

/** Every made-up gallery: what the API answers of, and the tracker has the torrents of. */
export const GALLERIES: readonly StandInGallery[] = [GALLERY, UPDATED];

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

/**
 * The site's API's answer to `gdata` of a made-up gallery, in its real
 * shape (eh-real/api.json), its letters beyond ASCII and its slashes escaped
 * as the real one escapes them; or the API's own error where the token is
 * not the gallery's. Its `torrents` are all of the gallery's, the outdated
 * ones too.
 */
export function gdataAnswer(gid: number, token: string): string {
  const found = GALLERIES.find((one) => one.gid === gid && one.token === token);
  const gallery = found
    ? {
        gid,
        token,
        ...(found === GALLERY ? API_TITLES : { title: found.title, title_jpn: "" }),
        category: "Doujinshi",
        thumb: "https://ehgt.org/w/00/000/00000-standin.webp",
        uploader: "stand-in",
        posted: "1797768000",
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
  return JSON.stringify({ gmetadata: [gallery] })
    .replaceAll("/", "\\/")
    .replace(
      /[\u0080-\uffff]/g,
      (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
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
  .ido, .stuffbox { background: ${ground}; }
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

/** The search page, `/?f_search=…`: the form, what it found, and a link to the next page. */
export function searchPage({
  host = "e-hentai.org",
  query = "",
}: { host?: EHentaiHost; query?: string } = {}): string {
  const site = `https://${host}`;
  const next = `${site}/?f_search=${encodeURIComponent(query)}&amp;next=${GALLERY.gid}`;
  return page(
    host,
    "E-Hentai Galleries - The Free Hentai Doujinshi, Manga and Image Gallery System",
    `<div class="ido">
<div id="toppane">
<h1 class="ih">E-Hentai Galleries: The Free Hentai Doujinshi, Manga and Image Gallery System</h1><div id="searchbox" class="idi"><form action="${site}/" method="get" style="margin:0px; padding:0px"><input type="hidden" id="f_cats" name="f_cats" value="0" disabled="disabled"><div><input type="text" id="f_search" name="f_search" placeholder="Search Keywords" value="${escape(query)}" size="90" maxlength="200"><input type="submit" value="Search" onclick="search_presubmit()"><input type="button" value="Clear" onclick="top.location.href='${site}/'; return false"></div></form></div>
</div>
<div class="searchtext"><p>Found 1 result. </p></div>
<table class="itg gltc"><tbody><tr><th></th><th>Published</th><th>Title</th></tr><tr><td class="gl1c glcat"><div class="cn ct2">Doujinshi</div></td><td class="gl2c"><div id="posted_${GALLERY.gid}">2026-12-20 12:00</div></td><td class="gl3c glname"><a href="${site}/g/${GALLERY.gid}/${GALLERY.token}/"><div class="glink">${escape(GALLERY.title)}</div></a></td></tr></tbody></table>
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
<tr><td style="width:180px"><span style="font-weight:bold">Posted:</span> <span>2026-12-20 12:00</span></td><td style="width:150px"><span style="font-weight:bold">Size:</span> 51.20 MiB</td><td></td><td style="width:80px"><span style="font-weight:bold">Seeds:</span> 1</td><td style="width:80px"><span style="font-weight:bold">Peers:</span> 0</td><td style="width:100px; text-align:center"><span style="font-weight:bold">Downloads:</span> 9</td></tr>
<tr><td colspan="5"><span style="font-weight:bold">Uploader:</span> stand-in</td><td rowspan="2" style="width:100px; text-align:center"><input type="submit" name="torrent_info" value="Information" style="width:80px"></td></tr>
<tr><td colspan="5"> &nbsp; <a href="${address}" onclick="document.location='${address}'; return false">${escape(torrent.name)}</a></td></tr>
</tbody></table>
</div>
</form>`;
  };
  const current = gallery.torrents.filter((torrent) => !torrent.outdated);
  const outdated = gallery.torrents.filter((torrent) => torrent.outdated);
  const forms = [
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

/** A page of the site where the tool does nothing: a gallery, which has no search. */
export function galleryPage({
  host = "e-hentai.org",
}: { host?: EHentaiHost } = {}): string {
  return page(
    host,
    `${GALLERY.title} - E-Hentai Galleries`,
    `<div class="gm"><h1 id="gn">${escape(GALLERY.title)}</h1></div>`,
  );
}
