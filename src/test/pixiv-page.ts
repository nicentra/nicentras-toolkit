// pixiv's page in the document of a unit test: the stand-in's page of a
// work, or the followed feed (`src/test/pixiv.ts`), at its address, with
// pixiv's own script, and the stand-in's answers in place of `fetch`, with
// the session's cookie where the browser is signed in, as the browser sends
// it. What was asked is the stand-in's `asked`.
import { vi } from "vitest";
import {
  PIXIV_SESSION,
  PIXIV_WORK,
  type PixivBehaviour,
  type PixivStandIn,
  type PixivWork,
  pixivScript,
} from "./pixiv";
import { type PixivListBehaviour, pixivListScript } from "./pixiv-list";
import { showPage } from "./show-page";

declare global {
  interface Window {
    /** happy-dom's own: the document's address set without a load. */
    happyDOM: { setURL: (url: string) => void };
  }
}

/**
 * Show `work`'s page of `standIn`, at `path` (`/artworks/<id>` by default,
 * `PIXIV_FEED_PATH` for the feed), signed in or not, with pixiv's script
 * behaving as `behaviour` says. Gives back what stops pixiv's script, as the
 * page is left.
 */
export function showPixiv(
  standIn: PixivStandIn,
  {
    work = PIXIV_WORK,
    signedIn = true,
    path = `/artworks/${work.id}`,
    behaviour = {} as PixivBehaviour & PixivListBehaviour,
  }: {
    work?: PixivWork;
    signedIn?: boolean;
    path?: string;
    behaviour?: PixivBehaviour & PixivListBehaviour;
  } = {},
): () => void {
  const cookie = signedIn ? `${PIXIV_SESSION.name}=${PIXIV_SESSION.value}` : "";
  const answer = (method: string, input: string, init: RequestInit = {}) => {
    const headers = Object.fromEntries(
      [...new Headers(init.headers)].map(([name, value]) => [
        name.toLowerCase(),
        value,
      ]),
    );
    if (cookie && init.credentials !== "omit") headers.cookie = cookie;
    const url = new URL(input, "https://www.pixiv.net");
    return standIn.answer({
      method,
      path: `${url.pathname}${url.search}`,
      headers,
      body: typeof init.body === "string" ? init.body : "",
    });
  };

  window.happyDOM.setURL(`https://www.pixiv.net${path}`);
  const page = answer("GET", path);
  showPage(page.body);
  document.documentElement.lang = /<html lang="(\w+)"/.exec(page.body)?.[1] ?? "en";
  vi.stubGlobal(
    "fetch",
    async (input: URL | string | Request, init: RequestInit = {}) => {
      const url = input instanceof Request ? input.url : String(input);
      const answered = answer(init.method ?? "GET", url, init);
      return new Response(answered.body, {
        status: answered.status,
        headers: { "Content-Type": answered.type },
      });
    },
  );
  const stops = [
    pixivScript(document, behaviour),
    pixivListScript(document, behaviour),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
