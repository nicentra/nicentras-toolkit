// The page's requests of Danbooru's API in a unit test: `fetch` answered by
// the stand-in's API (`danbooru-api.ts`), with what each request carried
// written down.
import { vi } from "vitest";
import { type DanbooruApi, danbooruApi } from "./danbooru-api";

/** A request the page made: its method, its address, and what it carried. */
export type Asked = {
  method: string;
  url: URL;
  /** Its `X-CSRF-Token`, if it sent one. */
  token: string | null;
  credentials: RequestCredentials | undefined;
};

/**
 * Put the stand-in's API in place of `fetch`, and give back the API (its
 * posts, favourites and votes) and every request made of it, in order.
 * `refuse` answers the requests it matches with that status instead.
 */
export function stubDanbooru({
  api = danbooruApi(),
  refuse,
}: {
  api?: DanbooruApi;
  refuse?: { match: (asked: Asked) => boolean; status: number; message: string };
} = {}): { api: DanbooruApi; asked: Asked[] } {
  const asked: Asked[] = [];
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const request: Asked = {
      method: init.method ?? "GET",
      url: new URL(String(input)),
      token: new Headers(init.headers).get("X-CSRF-Token"),
      credentials: init.credentials,
    };
    asked.push(request);
    const answered = refuse?.match(request)
      ? { status: refuse.status, body: { success: false, message: refuse.message } }
      : (api.answer(request.method, request.url) ?? {
          status: 404,
          body: { success: false, message: "Not Found" },
        });
    return new Response(
      answered.body === undefined ? null : JSON.stringify(answered.body),
      { status: answered.status, headers: { "Content-Type": "application/json" } },
    );
  });
  return { api, asked };
}
