// The owner's LANraragi, asked for its archives in the background script, and
// which galleries an archive is of. Its API key goes into the `Authorization`
// header and nowhere else, and its address into no word that is said of it.
import { below, getJson } from "@/server/ask";
import { Failure } from "@/server/failure";
import { type Named, isGid, isToken } from "./gdata";
import type { Lanraragi } from "./settings";
import { bytesToBase64 } from "./transmission";

/** What of an archive the tool reads, as LANraragi lists it. */
export type ListedArchive = {
  arcid?: unknown;
  filename?: unknown;
  /** Its tags, one after the other, with a comma between two. */
  tags?: unknown;
};

/** An archive's id, which LANraragi makes of its contents. */
export const isArchiveId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{40}$/.test(value);

/** Where an archive is read in LANraragi. */
export const readerAddress = (url: string, id: string): string =>
  below(url, `/reader?id=${encodeURIComponent(id)}`);

/**
 * Every archive LANraragi lists, asked without the browser's cookies; a
 * `Failure` says what stood in the way.
 */
export async function askArchives({
  url,
  apiKey,
}: Lanraragi): Promise<ListedArchive[]> {
  const answer = await getJson({
    name: "LANraragi",
    url,
    path: "/api/archives",
    headers: apiKey
      ? {
          Authorization: `Bearer ${bytesToBase64(new TextEncoder().encode(apiKey))}`,
        }
      : {},
    refused: apiKey
      ? "LANraragi refused the API key."
      : "LANraragi asks for its API key, which is in its settings, under Security.",
  });
  if (!Array.isArray(answer))
    throw new Failure("What answers at this address is not LANraragi.");
  return (answer as unknown[]).filter(
    (archive): archive is ListedArchive =>
      typeof archive === "object" && archive !== null,
  );
}

/** A tag that says where an archive is from, where that is a gallery of the two sites. */
const SOURCE =
  /^source:\s*(?:https?:\/\/)?(?:www\.)?e[-x]hentai\.org\/g\/(\d+)\/([0-9a-f]+)\/?$/i;

/** What the tool names a gallery's torrent with, in an archive's file name. */
const NAMED = /\[GID (\d+) GT ([0-9a-f]+)\]/gi;

/**
 * The galleries an archive is of: those its `source:` tags name, of which it
 * can have two, else the one that its file's name does, as the tool names a
 * torrent. None where neither tells one.
 */
export function galleriesOf({ tags, filename }: ListedArchive): Named[] {
  const tagged = (typeof tags === "string" ? tags : "")
    .split(",")
    .map((tag) => SOURCE.exec(tag.trim()));
  const [inName] = [
    ...(typeof filename === "string" ? filename : "").matchAll(NAMED),
  ].slice(-1);
  const byTag = named(tagged);
  return byTag.length ? byTag : named([inName]);
}

/** The galleries of what was matched, each once. */
function named(matches: readonly (RegExpExecArray | null | undefined)[]): Named[] {
  const galleries = new Map<string, Named>();
  for (const match of matches) {
    const gid = match?.[1];
    const token = match?.[2]?.toLowerCase();
    if (isGid(gid) && isToken(token)) galleries.set(gid, { gid, token });
  }
  return [...galleries.values()];
}
