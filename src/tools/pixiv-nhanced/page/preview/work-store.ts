// What the preview knows of the works it shows, for as long as the page is
// open: each work, its images and its frames are asked of pixiv once, where
// it answered; and whether the account bookmarked each, as pixiv said it and
// as the preview's heart and its share changed it since. A change is shown at
// once, and taken back where pixiv does not take it.
import { type Asker, askerOf, readFollowed } from "../api";
import { pageData } from "../pixiv";
import { type Press, setBookmark, type Times, type Undone } from "../steps";
import {
  type Artwork,
  type Picture,
  readArtwork,
  readPictures,
  readUgoira,
  type Ugoira,
} from "./work";

export type WorkStore = {
  /** Whether pixiv is signed in, and the account that is. */
  readonly signedIn: boolean;
  readonly self: string | null;
  /** Called as what is known of a work changes: the preview's to set. */
  onChange: () => void;
  /** The work, where pixiv has said it. */
  get(id: string): Artwork | undefined;
  /** The work, asked where it is not known: null where pixiv gives none. */
  load(id: string): Promise<Artwork | null>;
  /** Its images, where they are known: a work of one image has its first. */
  pictures(id: string): Picture[] | undefined;
  loadPictures(id: string): Promise<Picture[] | null>;
  /** A ugoira's frames, where they are known. */
  ugoira(id: string): Ugoira | undefined;
  loadUgoira(id: string): Promise<Ugoira | null>;
  /** Whether the account follows an artist, asked anew each time. */
  followed(userId: string): Promise<boolean | null>;
  /** The work's bookmark as the preview shows it, where the work is known. */
  bookmark(id: string): { bookmarked: boolean; count: number } | null;
  /** Have the work bookmarked, or not; one change of a work after the other. */
  setBookmark(id: string, want: boolean, press?: Press): Promise<Undone>;
  /**
   * How pixiv's own heart of the work is drawn as the work is shown: where it
   * turned since the last time, the owner clicked it, and pixiv is asked anew.
   */
  sawHeart(id: string, full: boolean): void;
};

/** What `ask` answers for an id, asked once: a failure is asked again the next time. */
function once<T>(ask: (id: string) => Promise<T | null>) {
  const known = new Map<string, T>();
  const asking = new Map<string, Promise<T | null>>();
  return {
    known,
    load(id: string): Promise<T | null> {
      const have = known.get(id);
      if (have !== undefined) return Promise.resolve(have);
      const under = asking.get(id);
      if (under) return under;
      const asked = ask(id).then((value) => {
        asking.delete(id);
        if (value !== null) known.set(id, value);
        return value;
      });
      asking.set(id, asked);
      return asked;
    },
  };
}

export function createWorkStore({ times }: { times?: Times } = {}): WorkStore {
  const page = pageData(document);
  const asker: Asker = askerOf(
    page ?? { signedIn: false, token: "", self: null },
    document.location.origin,
  );
  const works = once((id) => readArtwork(asker, id));
  const pictures = once((id) => readPictures(asker, id));
  const ugoiras = once((id) => readUgoira(asker, id));
  /** The changes of a bookmark under way: what the last one wants, and how many there are. */
  const writes = new Map<
    string,
    { want: boolean; under: number; last: Promise<unknown> }
  >();
  /** pixiv's own hearts, as they were drawn when they were last seen. */
  const hearts = new Map<string, boolean>();

  async function readAgain(id: string) {
    const work = await readArtwork(asker, id);
    if (!work || writes.has(id)) return;
    works.known.set(id, work);
    store.onChange();
  }

  const store: WorkStore = {
    signedIn: !!page?.signedIn,
    self: page?.self ?? null,
    onChange: () => undefined,
    get: (id) => works.known.get(id),
    load: (id) => works.load(id),
    pictures: (id) => {
      const work = works.known.get(id);
      return pictures.known.get(id) ?? (work?.count === 1 ? [work.first] : undefined);
    },
    loadPictures: async (id) => store.pictures(id) ?? (await pictures.load(id)),
    ugoira: (id) => ugoiras.known.get(id),
    loadUgoira: (id) => ugoiras.load(id),
    followed: (userId) => readFollowed(asker, userId),

    bookmark(id) {
      const work = works.known.get(id);
      if (!work) return null;
      const bookmarked = writes.get(id)?.want ?? work.bookmarked;
      const more = Number(bookmarked) - Number(work.bookmarked);
      return { bookmarked, count: Math.max(0, work.bookmarks + more) };
    },

    async setBookmark(id, want, press) {
      const write = writes.get(id) ?? { want, under: 0, last: Promise.resolve() };
      writes.set(id, write);
      write.want = want;
      write.under++;
      store.onChange();
      const turn = write.last.then(() =>
        setBookmark(document, id, want, { press, times }),
      );
      write.last = turn.catch(() => undefined);
      try {
        const end = await turn;
        const work = works.known.get(id);
        const took =
          "bookmark" in end && (end.bookmark === "done" || end.bookmark === "already");
        if (work && took && work.bookmarked !== want) {
          work.bookmarked = want;
          work.bookmarks = Math.max(0, work.bookmarks + (want ? 1 : -1));
        }
        return end;
      } finally {
        if (!--write.under) writes.delete(id);
        store.onChange();
      }
    },

    sawHeart(id, full) {
      const before = hearts.get(id);
      hearts.set(id, full);
      if (before === undefined || before === full) return;
      const work = works.known.get(id);
      if (work && work.bookmarked !== full && !writes.has(id)) void readAgain(id);
    },
  };
  return store;
}
