// The stand-in qBittorrent of `qbittorrent.ts` in place of `fetch`, for a
// unit test: what is asked below its address it answers, and anything else is
// the test's to answer.
import { vi } from "vitest";
import {
  type QbittorrentOptions,
  type QbittorrentStandIn,
  standInQbittorrent,
} from "./qbittorrent";

/**
 * Put a stand-in qBittorrent at `url` in place of `fetch` for the test. What
 * is asked of another address is `others`'s to answer, or refused as by a
 * network that has no such host. A POST has the extension's `Origin`, as
 * Firefox sends it (seen in Firefox 162).
 */
export function fakeQbittorrent(
  url: string,
  options: QbittorrentOptions = {},
  others: (address: string, init: RequestInit) => Promise<Response> | Response = () => {
    throw new TypeError("NetworkError when attempting to fetch resource.");
  },
): QbittorrentStandIn & { requests: { address: string; init: RequestInit }[] } {
  const qbittorrent = standInQbittorrent(options);
  const requests: { address: string; init: RequestInit }[] = [];
  const api = `${url}/api/v2/`;
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const address = String(input);
    requests.push({ address, init });
    if (!address.startsWith(api)) return others(address, init);
    const headers = new Headers(init.headers);
    const method = init.method ?? "GET";
    if (method !== "GET") headers.set("Origin", "moz-extension://made-up");
    const [path = "", query] = address.slice(api.length).split("?");
    const { status, type, body } = await qbittorrent.answer({
      method,
      path,
      query: new URLSearchParams(query),
      header: (name) => headers.get(name),
      form: (init.body ?? null) as FormData | URLSearchParams | null,
    });
    return new Response(body, { status, headers: { "Content-Type": type } });
  });
  return Object.assign(qbittorrent, { requests });
}
