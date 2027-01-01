// How many new posts each saved search has, in Danbooru's page (#109): a page
// that shows a saved search's first posts writes down that it was opened,
// and the open menu of saved searches asks for those in sight in it, one
// after the other, and says what came of it beside each. How a search is
// asked for, how fast, and what is kept of it are `../new-posts.ts`'s.
import {
  getNewPosts,
  isGood,
  type NewPosts,
  newestTags,
  pauseBefore,
  plainSearch,
  setNewPosts,
  sinceTags,
  watchNewPosts,
} from "../new-posts";
import { canonicalQuery, type User } from "../query";
import type { Settings } from "../settings";
import { h } from "./h";
import { api, type Ask, DanbooruError } from "./preview/api";
import { countPosts } from "./preview/pages";

/** A saved search in the open menu. */
export type Row = {
  query: string;
  /** The search's link, whose tip says why there is no number. */
  item: HTMLElement;
  /** Where the number goes, at the link's right end. */
  slot: HTMLElement;
};

export type NewInSearches = {
  /** How many of the saved searches had something new when they were last looked at. */
  withNew(): number;
  /** The menu is open with `rows`, top first: show what is new in each. Gives back what ends it. */
  menuOpen(rows: readonly Row[]): () => void;
  /** The list of saved searches has changed. */
  listChanged(): Promise<void>;
};

/** What stopped the asking, in the words of a search's tip. */
const STOPPED = {
  throttled: "Danbooru asks to wait: open the menu again in a moment.",
  unreachable: "Danbooru could not be reached.",
};

/**
 * What the page shows of a search's first page: the search in its canonical
 * form, and the highest number of its posts (null where it has none, or where
 * Danbooru says that it hides some from the account, which it counts all the
 * same: one of them may be the newest). Null where the page is none: a post, a
 * later page, Danbooru's word of an error.
 */
export function firstPage(
  user: User,
  href = location.href,
): { query: string; highest: number | null } | null {
  const { pathname, searchParams } = new URL(href);
  if (pathname !== "/" && pathname !== "/posts") return null;
  if (!["", "1"].includes(searchParams.get("page") ?? "")) return null;
  if (!document.getElementById("posts")) return null;
  const ids = [
    ...document.querySelectorAll<HTMLElement>("#posts article.post-preview[data-id]"),
  ]
    .map((article) => Number(article.dataset.id))
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  return {
    query: canonicalQuery(searchParams.get("tags") ?? "", user),
    highest:
      ids.length && !document.querySelector("#posts .hidden-posts-notice")
        ? Math.max(...ids)
        : null,
  };
}

/**
 * Read what is kept of the saved searches, and write down that the one whose
 * first page this is was opened. `changed` is called whenever `withNew` may
 * say otherwise. Nothing is written in a private window (`privateWindow`):
 * what is found there counts in its page alone.
 */
export async function createNewInSearches({
  user,
  kept,
  privateWindow,
  changed,
  ask = api,
  signal,
}: {
  user: User;
  /** The settings as they are now, which the caller keeps current. */
  kept: Pick<Settings, "savedSearches">;
  privateWindow: boolean;
  changed: () => void;
  ask?: Ask;
  /** Takes the listeners away once it is aborted: a test's. */
  signal?: AbortSignal;
}): Promise<NewInSearches> {
  const canonical = (query: string) => canonicalQuery(query, user);
  const saved = () => kept.savedSearches.map(({ query }) => canonical(query));
  const loadedAt = Date.now();
  const here = firstPage(user);

  let entries = await getNewPosts(saved());
  /** Shows the open menu's rows again. */
  let render: () => void = () => undefined;
  /** What is being asked now: nothing else is asked until it is through. */
  let asking: Promise<unknown> = Promise.resolve();

  const show = () => {
    render();
    changed();
  };

  function keep(query: string, entry: NewPosts) {
    // A search deleted meanwhile takes its entry with it.
    if (!saved().includes(query)) return;
    entries.set(query, entry);
    if (!privateWindow) setNewPosts(query, entry).catch(() => undefined);
    show();
  }

  /**
   * Ask for what is not known of a search: its newest post where that is not
   * known, or how many posts came after it. What stopped Danbooru from
   * answering at all is given back; a refusal is an answer without a number,
   * as the next would be refused as well (a search that takes too long).
   */
  async function lookAt(query: string): Promise<keyof typeof STOPPED | null> {
    const search = plainSearch(query);
    if (!search) return null;
    const was = entries.get(query);
    const newest = was?.newest ?? null;
    const answer: NewPosts = {
      newest,
      opened: was?.opened ?? false,
      count: null,
      at: 0,
    };
    try {
      if (newest === null) {
        answer.newest = await newestOf(ask, newestTags(search));
        answer.count = answer.newest === null ? null : 0;
      } else {
        const tags = sinceTags(search, newest);
        answer.count = tags === null ? 0 : await countPosts(ask, tags);
      }
    } catch (error) {
      if (!(error instanceof DanbooruError)) return "unreachable";
      if (error.status === 429) return "throttled";
    }
    answer.at = Date.now();
    // Opened in another tab meanwhile: the number is of posts seen there.
    const now = entries.get(query);
    if ((now?.newest ?? null) === newest && (now?.opened ?? false) === answer.opened)
      keep(query, answer);
    return null;
  }

  /** `lookAt`, once what is being asked is through. */
  function askNext(query: string) {
    const asked = asking.then(() => lookAt(query));
    asking = asked;
    return asked;
  }

  /** Write down that the page's search was opened, if it is a saved one. */
  function opened() {
    if (!here || !saved().includes(here.query)) return;
    const search = plainSearch(here.query);
    if (!search) return;
    if (!search.ordered && here.highest !== null) {
      // A page the browser kept may be older than the last one opened.
      const newest = Math.max(here.highest, entries.get(here.query)?.newest ?? 0);
      keep(here.query, { newest, opened: true, count: 0, at: loadedAt });
      return;
    }
    // The page does not tell its newest: the number goes at once, and the
    // newest is asked. Where that fails, the menu asks for it.
    keep(here.query, { newest: null, opened: true, count: null, at: 0 });
    if (!privateWindow) void askNext(here.query);
  }

  const stop = watchNewPosts((query, entry) => {
    if (!saved().includes(query)) return;
    if (entry) entries.set(query, entry);
    else entries.delete(query);
    show();
  });
  signal?.addEventListener("abort", stop);
  // A page the browser brings back as it was has heard of no change since.
  window.addEventListener(
    "pageshow",
    (event) => {
      if (event.persisted) void readAgain();
    },
    { signal },
  );

  async function readAgain() {
    const read = await getNewPosts(saved());
    entries = privateWindow ? new Map([...read, ...entries]) : read;
    show();
  }

  opened();

  return {
    withNew: () => saved().filter((query) => entries.get(query)?.count).length,

    async listChanged() {
      await readAgain();
      // Saved, or brought in, while the page shows it.
      if (here && !entries.has(here.query)) opened();
    },

    menuOpen(rows) {
      const inMenu = rows.map((row) => {
        const query = canonical(row.query);
        return { ...row, query, title: row.item.title, can: !!plainSearch(query) };
      });
      const inSight = new Set<Element>();
      // Once in an opening, whatever came of it.
      const asked = new Set<string>();
      let open = true;
      let running = false;
      let stopped: keyof typeof STOPPED | null = null;

      const mine = () => {
        const now = Date.now();
        for (const { query, item, slot, title, can } of inMenu) {
          const entry = entries.get(query);
          const good = isGood(entry, now) ? entry : undefined;
          slot.replaceChildren(...numberOf(good));
          const why = !can
            ? "New posts can't be counted for this search."
            : good
              ? whyNone(good)
              : stopped && STOPPED[stopped];
          item.title = why ? `${title}\n${why}` : title;
        }
      };
      render = mine;
      mine();

      const next = () =>
        inMenu.find(
          ({ query, item, can }) =>
            can &&
            inSight.has(item) &&
            !asked.has(query) &&
            !isGood(entries.get(query), Date.now()) &&
            // Its newest would be asked anew in each page, as it is not kept.
            !(privateWindow && typeof entries.get(query)?.newest !== "number"),
        );

      async function run() {
        if (running) return;
        running = true;
        // What the page, or the menu before, asks still.
        await asking.catch(() => undefined);
        while (open && !stopped) {
          const row = next();
          if (!row) break;
          const pause = pauseBefore(
            [...entries.values()].map(({ at }) => at),
            Date.now(),
          );
          // What is in sight may be another once that is over.
          if (pause) await new Promise((done) => setTimeout(done, pause));
          else {
            asked.add(row.query);
            stopped = await askNext(row.query);
          }
        }
        running = false;
        if (open) mine();
      }

      const observer = new IntersectionObserver(
        (seen) => {
          for (const { target, intersectionRatio } of seen) {
            if (intersectionRatio >= HALF) inSight.add(target);
            else inSight.delete(target);
          }
          void run();
        },
        { threshold: HALF },
      );
      for (const { item } of inMenu) observer.observe(item);

      return () => {
        open = false;
        observer.disconnect();
        if (render === mine) render = () => undefined;
      };
    },
  };
}

/** How much of a search's line has to be in sight for it to be asked for. */
const HALF = 0.5;

/** The number of a search's newest post; 0 where it has none, null where Danbooru did not say. */
async function newestOf(ask: Ask, tags: string): Promise<number | null> {
  const posts = await ask("/posts.json", { params: { tags, limit: 1, only: "id" } });
  if (!Array.isArray(posts)) return null;
  const [post] = posts as { id?: unknown }[];
  if (!post) return 0;
  return Number.isSafeInteger(post.id) ? Number(post.id) : null;
}

/** What stands beside a search: nothing until it is known, or where there is no number. */
function numberOf(entry: NewPosts | undefined): HTMLElement[] {
  if (!entry || entry.count === null) return [];
  if (entry.count)
    return [
      h("span", {
        class: "dbx-new",
        text: `${entry.count.toLocaleString("en")} new`,
      }),
    ];
  return entry.opened
    ? [h("span", { class: "dbx-nothing-new", text: "nothing new" })]
    : [];
}

/** Why an answer shows nothing beside a search, for its tip. */
function whyNone({ count, opened }: NewPosts): string | null {
  if (count === null) return "Danbooru gave no number of new posts.";
  if (count === 0 && !opened)
    return "Not opened yet: nothing came since it was first looked at.";
  return null;
}
