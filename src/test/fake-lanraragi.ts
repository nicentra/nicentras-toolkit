// The stand-in LANraragi of `lanraragi.ts` in place of `fetch`, with the
// site's API beside it, for a unit test.
import { vi } from "vitest";
import { gdataAnswers } from "./e-hentai";
import {
  type LanraragiOptions,
  type LanraragiStandIn,
  standInLanraragi,
} from "./lanraragi";

/** A gallery as the API is asked for one. */
type Asked = [number, string];

/**
 * Put a stand-in LANraragi at `url` in place of `fetch` for the test, and the
 * site's API, which `api` answers for, as the made-up galleries' where it is
 * not given. Any other address is one that no host has.
 */
export function fakeLanraragi(
  url: string,
  options: LanraragiOptions = {},
  api: (gidlist: Asked[]) => Response | Promise<Response> = (gidlist) =>
    new Response(gdataAnswers(gidlist)),
): LanraragiStandIn & {
  requests: { address: string; init: RequestInit }[];
  /** What the API was asked for, request by request. */
  asked: Asked[][];
} {
  const lanraragi = standInLanraragi(options);
  const requests: { address: string; init: RequestInit }[] = [];
  const asked: Asked[][] = [];
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const address = String(input);
    requests.push({ address, init });
    if (address === "https://api.e-hentai.org/api.php") {
      const { gidlist } = JSON.parse(init.body as string) as { gidlist: Asked[] };
      asked.push(gidlist);
      return api(gidlist);
    }
    if (!address.startsWith(`${url}/`))
      throw new TypeError("NetworkError when attempting to fetch resource.");
    const headers = new Headers(init.headers);
    const { status, type, body } = lanraragi.answer(address.slice(url.length), (name) =>
      headers.get(name),
    );
    return new Response(body, { status, headers: { "Content-Type": type } });
  });
  return Object.assign(lanraragi, { requests, asked });
}
