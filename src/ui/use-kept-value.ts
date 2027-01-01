// A value that is kept, on a page of the extension, as it stands now and as it
// changes: a server's library, how the last asking of it went.
import { useEffect, useState } from "react";

/** Where a value is kept: how it is read, and heard of as it changes (`keptOrNot`). */
export type Store<T> = {
  get: () => Promise<T>;
  watch: (heard: (value: T) => void) => () => void;
};

/**
 * The value of `store`, which is the same object at every render (a module's
 * constant): null until it is read. A change heard of before that is the
 * newer one, and stays.
 */
export function useKeptValue<T>(store: Store<T>): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let gone = false;
    let heard = false;
    const stop = store.watch((now) => {
      heard = true;
      setValue(now);
    });
    store.get().then(
      (now) => {
        if (!gone && !heard) setValue(now);
      },
      () => undefined,
    );
    return () => {
      gone = true;
      stop();
    };
  }, [store]);
  return value;
}
