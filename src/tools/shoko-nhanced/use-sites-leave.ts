// Whether Firefox lets the tool into each of its sites, which the owner can
// take away in `about:addons`, one by one.
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { ANILIST_ORIGINS } from "./anilist";
import { SITE_ORIGINS } from "./sites";

/** Where the tool needs Firefox's leave: the sites, and AniList's API. */
const ORIGINS = [...SITE_ORIGINS, ...ANILIST_ORIGINS];

/**
 * The origins Firefox does not let the tool into as it stands now, none until
 * that is known; and what asks for them again, from a click, before anything
 * is awaited, as Firefox asks the owner only then.
 */
export function useSitesLeave(): [withdrawn: string[], ask: () => void] {
  const [withdrawn, setWithdrawn] = useState<string[]>([]);
  useEffect(() => {
    let gone = false;
    const look = () => {
      Promise.all(
        ORIGINS.map((origin) => browser.permissions.contains({ origins: [origin] })),
      ).then(
        (given) => {
          if (!gone) setWithdrawn(ORIGINS.filter((_, at) => !given[at]));
        },
        () => undefined,
      );
    };
    look();
    browser.permissions.onAdded.addListener(look);
    browser.permissions.onRemoved.addListener(look);
    return () => {
      gone = true;
      browser.permissions.onAdded.removeListener(look);
      browser.permissions.onRemoved.removeListener(look);
    };
  }, []);
  const ask = () => {
    browser.permissions.request({ origins: withdrawn }).then(
      (given) => {
        if (given) setWithdrawn([]);
      },
      () => undefined,
    );
  };
  return [withdrawn, ask];
}
