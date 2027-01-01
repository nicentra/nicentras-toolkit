// Firefox's leave to reach an address the owner gave, on the options page.
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { leaveFor } from "@/server/address";

/**
 * Whether Firefox lets the extension reach `url`, as it stands now, which
 * the owner can take away in `about:addons`; and what asks for it, from a
 * click, before anything is awaited.
 */
export function useReach(
  url: string | undefined,
): [{ url: string | undefined; granted: boolean | null }, () => void] {
  const [known, setKnown] = useState<{ url: string; granted: boolean } | null>(null);
  useEffect(() => {
    const origins = url === undefined ? null : leaveFor(url);
    if (url === undefined || !origins) return undefined;
    let gone = false;
    const look = () => {
      browser.permissions.contains({ origins }).then(
        (granted) => {
          if (!gone) setKnown({ url, granted });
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
  }, [url]);
  const askFor = () => {
    const origins = url === undefined ? null : leaveFor(url);
    if (!origins || url === undefined) return;
    browser.permissions.request({ origins }).then(
      (granted) => setKnown({ url, granted }),
      () => undefined,
    );
  };
  // An address no leave can be given for is never reached.
  const granted =
    url !== undefined && !leaveFor(url)
      ? false
      : known && known.url === url
        ? known.granted
        : null;
  return [{ url, granted }, askFor];
}
