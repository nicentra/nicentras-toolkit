// The stand-in pixiv, which the tests' proxy answers `https://www.pixiv.net/`
// with (`startFirefox({ sites })`). It is the unit tests' (`src/test/pixiv.ts`):
// a work's page, with the page's own script (`pixivScript`), which sends a
// follow as pixiv's does; and pixiv's answers to the work, a bookmark added
// or taken back, and a follow, each write only with the session's cookie
// (`PIXIV_SESSION`, which a test puts into the default store) and the page's
// token. What was done is written down (`done`).
import type { IncomingMessage, RequestListener } from "node:http";
import { type PixivStandIn, pixivScript, standInPixiv } from "../../src/test/pixiv.ts";

export const PIXIV = "www.pixiv.net";

export type PixivServer = PixivStandIn & {
  /** What answers the host, for the proxy. */
  listener: RequestListener;
  /** Every page and request asked for, by its method and path. */
  visited: string[];
};

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

export function standInPixivServer(
  options: Omit<Parameters<typeof standInPixiv>[0], "script"> = {},
): PixivServer {
  const standIn = standInPixiv({
    ...options,
    script: `<script>(${pixivScript.toString()})(document);</script>`,
  });
  const visited: string[] = [];
  const listener: RequestListener = (request, response) => {
    bodyOf(request).then(
      (body) => {
        const method = request.method ?? "GET";
        const path = request.url ?? "/";
        visited.push(`${method} ${path}`);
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
  return Object.assign(standIn, { listener, visited });
}
