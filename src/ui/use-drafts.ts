// The fields of a group of settings on the options page, those of a server of
// the owner's (Transmission, qBittorrent, LANraragi, Shoko): what is typed
// into them, over what is kept.
import { useEffect, useState } from "react";

/** Where the settings are kept: how they are read, and heard of as they change. */
type Store<T> = {
  get: () => Promise<T>;
  watch: (heard: (value: T) => void) => () => void;
};

/**
 * Settings as they are kept, and as the fields show them: a change made
 * elsewhere (an import, another options page) is shown in the field it
 * changes, and a field being typed in keeps what was typed.
 */
export function useDrafts<T extends Record<string, string>>({ get, watch }: Store<T>) {
  const [kept, setKept] = useState<T | null>(null);
  const [drafts, setDrafts] = useState<T | null>(null);
  useEffect(() => {
    let gone = false;
    let shown: T | null = null;
    const show = (now: T) => {
      const before = shown;
      shown = now;
      setKept(now);
      setDrafts((typed) => {
        if (!typed || !before) return now;
        const next = { ...typed };
        for (const name of Object.keys(now) as (keyof T)[])
          if (now[name] !== before[name]) next[name] = now[name];
        return next;
      });
    };
    const stop = watch((now) => {
      if (!gone) show(now);
    });
    get().then(
      (now) => {
        if (!gone && !shown) show(now);
      },
      () => undefined,
    );
    return () => {
      gone = true;
      stop();
    };
  }, [get, watch]);
  return { kept, drafts, setDrafts };
}
