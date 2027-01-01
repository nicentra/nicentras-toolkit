// Where the tool needs Firefox's leave.
import { ANILIST_ORIGINS } from "./anilist";
import { SITE_ORIGINS, SITES } from "./sites";

/** The sites, and AniList's API. */
export const ORIGINS = [...SITE_ORIGINS, ...ANILIST_ORIGINS];

/** What `origins` call themselves: "AniDB, AniList and hanime.tv". */
export function namesOf(origins: readonly string[]): string {
  const names = origins.map((origin) =>
    ANILIST_ORIGINS.includes(origin)
      ? "AniList's API"
      : (SITES.find((site) => origin === `${site.origin}/*`)?.name ?? origin),
  );
  return new Intl.ListFormat("en").format(names);
}
