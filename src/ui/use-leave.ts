// Firefox's leave for the sites a tool works on, on the extension's pages.
//
// Firefox gives an extension the sites of its manifest as it is installed, and
// never as it is updated: it neither gives nor asks for a site that an update
// brings (`Extension.sys.mjs` grants them for `ADDON_INSTALL` alone; tried in
// Firefox 162). Until the owner allows it, the tool runs in a page there only
// once they click the toolbar's button over it, and only in that page. They
// can take a site away in `about:addons` as well.
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";

export type Leave = {
  /** The origins Firefox does not let the extension into; null until that is known. */
  missing: string[] | null;
  /**
   * Ask the owner for them, from a click, before anything is awaited, as
   * Firefox asks only then.
   */
  ask: () => void;
};

/** How Firefox's leave for `origins` stands, as it changes: a module's constant. */
export function useLeave(origins: readonly string[]): Leave {
  // What is known is of the origins it was asked for: of others nothing is yet.
  const [known, setKnown] = useState<{
    of: readonly string[];
    missing: string[];
  } | null>(null);
  const missing = known?.of === origins ? known.missing : null;
  useEffect(() => {
    let gone = false;
    const look = () => {
      missingOf(origins).then(
        (now) => {
          if (!gone) setKnown({ of: origins, missing: now });
        },
        // Nothing is said of it then, and nothing waits for it.
        () => {
          if (!gone) setKnown({ of: origins, missing: [] });
        },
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
  }, [origins]);
  const ask = () => {
    if (!missing?.length) return;
    browser.permissions.request({ origins: missing }).then(
      (given) => {
        if (given) setKnown({ of: origins, missing: [] });
      },
      () => undefined,
    );
  };
  return { missing, ask };
}

/** Which of `origins` Firefox does not let the extension into now. */
export async function missingOf(origins: readonly string[]): Promise<string[]> {
  const given = await Promise.all(
    origins.map((origin) => browser.permissions.contains({ origins: [origin] })),
  );
  return origins.filter((_, at) => !given[at]);
}
