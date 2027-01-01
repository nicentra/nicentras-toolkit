// What the tool's part in a site's page says to the background script (#129),
// and how it is asked: what the page is, in the words that stand on it
// (`Page`), and nothing else. It says so by itself as the page is opened and
// as it goes on without a load, and where the background script asks.
import { type Browser, browser } from "wxt/browser";
import { type Page, SAYS_NOTHING, siteOf } from "./sites";

export const TOOL = "shoko-nhanced";

/** The longest text that is said of a page, and the most titles. */
export const MOST_LETTERS = 300;
export const MOST_TITLES = 20;
const MOST_ADDRESS = 2_000;

const isText =
  (most: number) =>
  (value: unknown): value is string =>
    typeof value === "string" && value.length <= most;

const orNull =
  (is: (value: unknown) => boolean) =>
  (value: unknown): boolean =>
    value === null || is(value);

const FIELDS: Record<keyof Page, (value: unknown) => boolean> = {
  url: isText(MOST_ADDRESS),
  heading: orNull(isText(MOST_LETTERS)),
  headingLink: orNull(isText(MOST_ADDRESS)),
  titles: (value) =>
    Array.isArray(value) &&
    value.length <= MOST_TITLES &&
    value.every(isText(MOST_LETTERS)),
  rating: orNull(isText(MOST_LETTERS)),
};

/** Whether `value` is what a page says: each field as it has to be, and no field more. */
export function isPage(value: unknown): value is Page {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const wanted = Object.entries(FIELDS);
  return (
    Object.keys(value).length === wanted.length &&
    wanted.every(
      ([name, is]) =>
        Object.hasOwn(value, name) && is((value as Record<string, unknown>)[name]),
    )
  );
}

/** What the page of `page` says now, no longer than it may be said. */
export function readPage(page: Document): Page {
  const url = page.location.href;
  const said = { ...SAYS_NOTHING, ...siteOf(url)?.says?.(page) };
  const cut = (text: string | null) => text?.slice(0, MOST_LETTERS) ?? null;
  return {
    url: url.slice(0, MOST_ADDRESS),
    heading: cut(said.heading),
    headingLink: said.headingLink?.slice(0, MOST_ADDRESS) ?? null,
    titles: said.titles
      .filter((title) => title)
      .slice(0, MOST_TITLES)
      .map((title) => title.slice(0, MOST_LETTERS)),
    rating: cut(said.rating),
  };
}

/**
 * Say to the background script what the page is, from the page: the message
 * that its listener takes as `page` (`messages.ts`). Nothing comes back.
 */
export function sayPage(page: Page): void {
  browser.runtime.sendMessage({ tool: TOOL, ask: "page", page }).catch(() => undefined);
}

/** What the background script asks a page: nothing but what it is. */
const SAY = { tool: TOOL, ask: "say" } as const;

const isSay = (message: unknown): boolean =>
  typeof message === "object" &&
  message !== null &&
  Object.keys(message).length === 2 &&
  (message as { tool?: unknown }).tool === SAY.tool &&
  (message as { ask?: unknown }).ask === SAY.ask;

/** Whether it came from this extension's background script: no tab, and a page of its own. */
const fromBackground = ({ id, tab, url }: Browser.runtime.MessageSender): boolean =>
  id === browser.runtime.id && !tab && !!url?.startsWith(browser.runtime.getURL("/"));

/** Have the page's part answer the background script with what the page is. */
export function answerBackground(): void {
  browser.runtime.onMessage.addListener(
    (message: unknown, sender: Browser.runtime.MessageSender) =>
      isSay(message) && fromBackground(sender)
        ? Promise.resolve(readPage(document))
        : undefined,
  );
}

/**
 * What a tab's page says it is, where the tab is on one of the sites: its
 * address alone where the tool's part does not answer, as in a page that was
 * open before the extension was installed.
 */
export async function pageOf({
  id,
  url,
}: {
  id?: number | undefined;
  url?: string | undefined;
}): Promise<Page | null> {
  if (id === undefined || !url || !siteOf(url)) return null;
  const said: unknown = await browser.tabs
    .sendMessage(id, SAY, { frameId: 0 })
    .catch(() => null);
  return isPage(said) && said.url === url ? said : { ...SAYS_NOTHING, url };
}
