// The made-up sites that Media Toolkit's states send, and the stand-in app
// that lists them: one site for each kind of outcome a sending has. Each site
// is a stand-in at a made-up address (`*.example`, which no one can own),
// which the tests' proxy answers: its sign-in page sets two cookies and the
// values its page keeps in its local storage, as a real site's does.
import type { RequestListener } from "node:http";
import {
  type AppStandIn,
  type ListedSite,
  type SiteAnswers,
  standInApp,
} from "../../tests/e2e/stand-ins.ts";

/** The pairing token of the stand-in app, made up. */
export const TOKEN = "the token of the pictures";

/** Who the sites say is signed in. */
export const ACCOUNT = "stand_in_owner";

type MadeUpSite = {
  /** As the app lists it. */
  listed: ListedSite;
  /** Whether the browser is signed in to it before anything is sent. */
  signedIn: boolean;
  /** What its page keeps in its local storage, by name. */
  keeps?: Record<string, string>;
  /** Whether its page fails to load: the connection is dropped. */
  drops?: boolean;
  /** How the app answers for it, where not as for a site it keeps and checks. */
  answers?: SiteAnswers;
};

const listed = (
  site: string,
  {
    wanted = true,
    checks = true,
    storage = [] as string[],
    saved = null as number | null,
    missing = [] as string[],
  } = {},
): ListedSite => ({ site, wanted, saved, storage, missing, checks });

/** When the app got the session it keeps of a site before: yesterday, in seconds. */
const YESTERDAY = Date.now() / 1000 - 26 * 60 * 60;

/** The sites, in the order the app lists them, each with what comes of sending it. */
export const MADE_UP_SITES: readonly MadeUpSite[] = [
  // Sent, a value of its page with it, and signed in as the account.
  {
    listed: listed("clips.example", { storage: ["authToken"] }),
    signedIn: true,
    keeps: { authToken: "a value of the page, made up" },
  },
  // Sent, and the site says nobody is signed in.
  {
    listed: listed("fans.example"),
    signedIn: true,
    answers: {
      check: { signedIn: false, as: null, detail: "The session has run out." },
    },
  },
  // Sent, and the site could not tell.
  {
    listed: listed("streams.example"),
    signedIn: true,
    answers: {
      check: { signedIn: null, as: null, detail: "The site took too long to answer." },
    },
  },
  // Sent, and the app refused to check it.
  {
    listed: listed("music.example"),
    signedIn: true,
    answers: {
      check: {
        status: 409,
        detail: "The app asks music.example at most once an hour.",
      },
    },
  },
  // Sent, and the app cannot check it.
  { listed: listed("art.example", { checks: false }), signedIn: true },
  // Sent, but its page has no value the app wants; the session the app kept
  // of it before, which it got yesterday, came without it too.
  {
    listed: listed("boards.example", {
      checks: false,
      storage: ["deviceId"],
      saved: YESTERDAY,
      missing: ["deviceId"],
    }),
    signedIn: true,
  },
  // Sent, but its page did not load to be read for a value.
  {
    listed: listed("radio.example", { checks: false, storage: ["listenerKey"] }),
    signedIn: true,
    keeps: { listenerKey: "a value of the page, made up" },
    drops: true,
  },
  // Refused by the app.
  {
    listed: listed("forum.example"),
    signedIn: true,
    answers: { put: { status: 409, detail: "forum.example is paused in the app." } },
  },
  // The app failed to keep it.
  {
    listed: listed("shop.example"),
    signedIn: true,
    answers: { put: { status: 500, detail: "The cookie file could not be written." } },
  },
  // Not signed in to in the browser: nothing is sent.
  { listed: listed("photos.example"), signedIn: false },
  // Not sent by "Send sessions": one of the other sites the app can use.
  { listed: listed("news.example", { wanted: false, checks: false }), signedIn: false },
];

/** Start the stand-in app on 127.0.0.1, listing the made-up sites. */
export function standInMediaToolkit(): Promise<AppStandIn> {
  return standInApp({
    token: TOKEN,
    sites: MADE_UP_SITES.map((site) => site.listed),
    signedInAs: ACCOUNT,
    answers: Object.fromEntries(
      MADE_UP_SITES.flatMap((site) =>
        site.answers ? [[site.listed.site, site.answers]] : [],
      ),
    ),
  });
}

/** What answers each made-up site's address, for the proxy. */
export function madeUpSites(): Record<string, RequestListener> {
  return Object.fromEntries(
    MADE_UP_SITES.map((site) => [site.listed.site, answering(site)]),
  );
}

/** Where the browser signs in to a site. */
export const signInAddress = (site: string) => `https://${site}/sign-in`;

/**
 * A made-up site: `/sign-in` signs the browser in, any other page is the
 * site's page, which keeps what it keeps, or drops the connection.
 */
function answering({
  listed: { site },
  keeps = {},
  drops,
}: MadeUpSite): RequestListener {
  return (request, response) => {
    const path = new URL(request.url ?? "/", `https://${site}`).pathname;
    if (path === "/favicon.ico") {
      response.writeHead(404);
      response.end();
      return;
    }
    if (path !== "/sign-in" && drops) {
      request.socket.destroy();
      return;
    }
    const cookies =
      path === "/sign-in"
        ? [
            `session=${encodeURIComponent(`the session of ${site}, made up`)}; Path=/; Secure; HttpOnly; SameSite=Lax`,
            "remember=yes; Path=/; Secure; SameSite=Lax; Max-Age=86400",
          ]
        : [];
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      ...(cookies.length ? { "Set-Cookie": cookies } : {}),
    });
    const kept = Object.entries(keeps)
      .map(
        ([name, value]) =>
          `localStorage.setItem(${JSON.stringify(name)}, ${JSON.stringify(value)});`,
      )
      .join("\n");
    response.end(`<!doctype html>
<title>${site}</title>
<script>${kept}</script>
<p>${path === "/sign-in" ? `Signed in to ${site}.` : site}</p>`);
  };
}
