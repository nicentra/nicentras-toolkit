// The stand-in Shoko of `shoko.ts` in place of `fetch`, with AniList's API
// beside it, for a unit test.
import { vi } from "vitest";
import { anilistAnswer } from "./anime-sites";
import { type ShokoOptions, type ShokoStandIn, standInShoko } from "./shoko";

/** AniList's answers, which a test can change. */
type AniList = {
  /** The bodies it was asked with. */
  asked: string[];
  /** What it answers instead: another status, as 429. */
  status: number | null;
};

/**
 * Put a stand-in Shoko at `url` in place of `fetch` for the test, and
 * AniList's API. Any other address is one that no host has.
 */
export function fakeShoko(
  url: string,
  options: ShokoOptions = {},
): ShokoStandIn & {
  requests: { address: string; init: RequestInit }[];
  anilist: AniList;
} {
  const shoko = standInShoko(options);
  const requests: { address: string; init: RequestInit }[] = [];
  const anilist: AniList = { asked: [], status: null };
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const address = String(input);
    requests.push({ address, init });
    if (address === "https://graphql.anilist.co") {
      anilist.asked.push(init.body as string);
      const { status, body } = anilistAnswer(init.body as string);
      return new Response(body, { status: anilist.status ?? status });
    }
    if (!address.startsWith(`${url}/`))
      throw new TypeError("NetworkError when attempting to fetch resource.");
    const headers = new Headers(init.headers);
    const { status, type, body } = shoko.answer(
      init.method ?? "GET",
      address.slice(url.length),
      (name) => headers.get(name),
    );
    return new Response(body, { status, headers: { "Content-Type": type } });
  });
  return Object.assign(shoko, { requests, anilist });
}
