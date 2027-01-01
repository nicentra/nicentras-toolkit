// The stand-in pixiv, which the tests' proxy answers `https://www.pixiv.net/`
// with (`startFirefox({ sites })`). It is the unit tests' (`src/test/pixiv.ts`):
// a work's page, under a language too, with the page's own script
// (`pixivScript`), which draws Follow as pixiv says the artist is followed,
// sends a follow or an unfollow and a bookmark of the heart as pixiv's does,
// and goes to another work without a load; and pixiv's answers to the work,
// its bookmark, the artist, a bookmark added or taken back, and a follow or
// an unfollow, each write only with the session's cookie (`PIXIV_SESSION`,
// which a test puts into the default store) and the page's token. What was
// done is written down (`done`), and every request, with whether it carried
// the session (`asked`, and `visited` as the server saw it). The followed feed
// (`PIXIV_FEED_PATH`) has the script of a list (`pixivListScript`): its hearts,
// and its pager, which goes from page to page without a load.
//
// pixiv's picture server, `i.pximg.net`, is another (`standInPixivFiles`): it
// refuses what does not come from a page of pixiv's, as the real one does, and
// has the works' pictures, drawn, and the ugoira's frames in a zip.
import type { IncomingMessage, RequestListener } from "node:http";
import type { WebDriver } from "selenium-webdriver";
import { pixivListScript } from "../../src/test/pixiv-list.ts";
import { imagesOf, pixivFrame } from "../../src/test/pixiv-works.ts";
import {
  PIXIV_FEED,
  PIXIV_OTHER_WORK,
  PIXIV_SESSION,
  PIXIV_WORK,
  type PixivStandIn,
  type PixivWork,
  pixivScript,
  standInPixiv,
} from "../../src/test/pixiv.ts";
import { zipOf } from "../../src/test/zip.ts";
import { drawn, type Drawing } from "./media.ts";
import { inExtension } from "./pages.ts";

export const PIXIV = "www.pixiv.net";
/** pixiv's picture server. */
export const PIXIV_FILES = "i.pximg.net";

export type PixivServer = PixivStandIn & {
  /** What answers the host, for the proxy. */
  listener: RequestListener;
  /** Every page and request asked for, by its method and path. */
  visited: string[];
  /** Which requests get no answer, by their path: none unless a test says so. */
  unanswered: (path: string) => boolean;
};

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

export function standInPixivServer({
  waits = false,
  ...options
}: Omit<NonNullable<Parameters<typeof standInPixiv>[0]>, "script"> & {
  /** Whether its page waits for a timer and a frame, as `pixivScript` says. */
  waits?: boolean;
} = {}): PixivServer {
  const standIn = standInPixiv({
    ...options,
    script: [
      `<script>(${pixivScript.toString()})(document, ${JSON.stringify({ waits })});</script>`,
      `<script>(${pixivListScript.toString()})(document);</script>`,
    ].join("\n"),
  });
  const visited: string[] = [];
  const listener: RequestListener = (request, response) => {
    bodyOf(request).then(
      (body) => {
        const method = request.method ?? "GET";
        const path = request.url ?? "/";
        visited.push(`${method} ${path}`);
        if (server.unanswered(path)) return;
        const headers = Object.fromEntries(
          Object.entries(request.headers).flatMap(([name, value]) =>
            typeof value === "string" ? [[name.toLowerCase(), value]] : [],
          ),
        );
        const answered = standIn.answer({ method, path, headers, body });
        response.writeHead(answered.status, { "Content-Type": answered.type });
        response.end(answered.body);
      },
      () => {
        response.writeHead(400, { "Content-Type": "text/plain" });
        response.end("Bad Request");
      },
    );
  };
  const server: PixivServer = Object.assign(standIn, {
    listener,
    visited,
    unanswered: () => false,
  });
  return server;
}

/**
 * Sign the browser in to the stand-in pixiv, outside containers, from a page
 * of the extension (`page` is the address of one).
 */
export async function signInToPixiv({
  driver,
  page,
}: {
  driver: WebDriver;
  page: (name: string) => string;
}): Promise<void> {
  await driver.get(page("options.html"));
  await inExtension(
    driver,
    `await browser.cookies.set({
       url: "https://www.pixiv.net/", name: args[0], value: args[1],
       secure: true, storeId: "firefox-default",
     });`,
    PIXIV_SESSION.name,
    PIXIV_SESSION.value,
  );
}

export type PixivFileServer = {
  /** The works whose files it has, which a test may add to. */
  works: PixivWork[];
  /** What answers the host, for the proxy. */
  answer: RequestListener;
  /** Every file asked for, by its path. */
  asked: string[];
  /** The files refused, as the request did not come from a page of pixiv's. */
  refused: string[];
  /** Which files get no answer, by their path: none unless a test says so. */
  unanswered: (path: string) => boolean;
};

/** The drawing that a work's image is: of a ugoira's, the frame `at`. */
function drawingOf(work: PixivWork, page: number, at = 0): Drawing {
  const [width, height] = imagesOf(work)[page] ?? [1, 1];
  return {
    width,
    height,
    hue: (work.id * 67 + page * 47) % 360,
    digit: page + 1,
    sun: work.frames ? (at + 1) / (work.frames.length + 1) : undefined,
  };
}

/** What `path` is of a work, as the files' addresses say it; null where it is none. */
function fileAt(path: string, works: readonly PixivWork[]) {
  const [, id, page] = /\/img\/(\d+)(?:_p(\d+))?[_.]/.exec(path) ?? [];
  const work = works.find((each) => String(each.id) === id);
  if (!work) return null;
  const drawing = drawingOf(work, Number(page ?? 0));
  const { width, height } = drawing;
  /** As large as `side` lets it be, never larger than it is. */
  const within = (side: number) => {
    const scale = Math.min(1, side / Math.max(width, height));
    return drawn(drawing, Math.round(width * scale), Math.round(height * scale));
  };
  if (path.startsWith("/img-zip-ugoira/"))
    return {
      type: "application/zip",
      body: zipOf(
        (work.frames ?? []).map((_, at) => [
          pixivFrame(at),
          drawn(drawingOf(work, 0, at), width, height),
        ]),
      ),
    };
  const [, side] = /^\/c\/(\d+)x\d+/.exec(path) ?? [];
  const body = /_(custom|square)1200\.jpg$/.test(path)
    ? drawn(drawing, Number(side), Number(side), { square: true })
    : path.startsWith("/img-original/")
      ? within(Number.POSITIVE_INFINITY)
      : within(Number(side ?? 1200));
  return { type: "image/png", body };
}

export function standInPixivFiles(
  works: readonly PixivWork[] = [PIXIV_WORK, PIXIV_OTHER_WORK, ...PIXIV_FEED.flat()],
): PixivFileServer {
  const asked: string[] = [];
  const refused: string[] = [];
  const made = new Map<string, NonNullable<ReturnType<typeof fileAt>>>();
  const answer: RequestListener = (request, response) => {
    const { pathname } = new URL(request.url ?? "/", `https://${PIXIV_FILES}`);
    asked.push(pathname);
    if (!request.headers.referer?.startsWith(`https://${PIXIV}/`)) {
      refused.push(pathname);
      response.writeHead(403, { "Content-Type": "text/html" });
      response.end("403 Forbidden");
      return;
    }
    if (server.unanswered(pathname)) return;
    const file = made.get(pathname) ?? fileAt(pathname, server.works);
    if (!file) {
      response.writeHead(404, { "Content-Type": "text/html" });
      response.end("404 Not Found");
      return;
    }
    made.set(pathname, file);
    response.writeHead(200, {
      "Content-Type": file.type,
      "Content-Length": file.body.length,
      "Cache-Control": "max-age=31536000",
      "Access-Control-Allow-Origin": "*",
    });
    response.end(file.body);
  };
  const server: PixivFileServer = {
    works: [...works],
    answer,
    asked,
    refused,
    unanswered: () => false,
  };
  return server;
}
