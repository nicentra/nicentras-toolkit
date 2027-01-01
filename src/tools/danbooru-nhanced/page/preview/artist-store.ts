// The artists the preview has asked Danbooru for (#110): each once while the
// page is open, as a card of them is first opened, never ahead. One whose
// answer failed is asked again the next time.
import type { Ask } from "./api";
import { type Artist, ARTIST_FIELDS, readArtists } from "./artist";

/** What is known of an artist: asked still, not answered, no entry, or the entry. */
export type Known =
  | { state: "asking" }
  | { state: "failed" }
  | { state: "none" }
  | { state: "entry"; artist: Artist };

export type ArtistStore = {
  /** What is known of the artist of a tag; one not asked for is `asking`. */
  get(name: string): Known;
  /** Ask for those of `names` not known yet, all in one request. Kept once they are answered. */
  ensure(names: readonly string[]): Promise<void>;
};

export function createArtistStore({ ask }: { ask: Ask }): ArtistStore {
  const known = new Map<string, Known>();
  const requests = new Map<string, Promise<void>>();

  async function request(names: readonly string[]) {
    try {
      const artists = readArtists(
        await ask("/artists.json", {
          params: {
            "search[name_comma]": names.join(","),
            limit: names.length,
            only: ARTIST_FIELDS,
          },
        }),
      );
      if (!artists) throw new Error("The answer is no list of artists.");
      for (const name of names) {
        const artist = artists.find((one) => one.name === name);
        known.set(name, artist ? { state: "entry", artist } : { state: "none" });
      }
    } catch (error) {
      console.error("[Danbooru nHanced] Failed to load artists", error);
      for (const name of names) known.set(name, { state: "failed" });
    } finally {
      for (const name of names) requests.delete(name);
    }
  }

  return {
    get: (name) => known.get(name) ?? { state: "asking" },
    async ensure(names) {
      const missing = [...new Set(names)].filter((name) => {
        const state = known.get(name)?.state;
        return !requests.has(name) && (state === undefined || state === "failed");
      });
      if (missing.length) {
        for (const name of missing) known.delete(name);
        const asked = request(missing);
        for (const name of missing) requests.set(name, asked);
      }
      await Promise.all(names.flatMap((name) => requests.get(name) ?? []));
    },
  };
}
