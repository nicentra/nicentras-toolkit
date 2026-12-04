// What the tool does in the background script: ask the app, read the sites'
// sessions and send them. The options page and the popup ask for it through
// `messages.ts`, so that a session is read and sent in one place, never passes
// through a page, and a sending goes on when the popup closes.
import { browser } from "wxt/browser";
import {
  type Checked,
  type Connection,
  checkSession,
  hello,
  type ListedSite,
  listSites,
  type Outcome,
  type Problem,
  putSession,
} from "./app";
import { readSession } from "./session";
import * as settings from "./settings";
import { originsFor } from "./sites";

/** What came of asking the app something: the answer, or what stood in the way. */
export type Reached<T> = { address: string } & (
  | { kind: "done"; value: T }
  | { kind: "problem"; problem: Problem }
);

/** A site the app lists, and whether the extension may read it. */
export type SiteStanding = ListedSite & { leave: boolean };

/** What came of sending one site. It holds nothing of the session. */
export type SiteResult = { site: string } & (
  | {
      kind: "sent";
      /** How many cookies the app kept. */
      cookies: number;
      /** What the app wanted of the page's storage and did not get. */
      missing: string[];
      /** Whether a page of the site was open to read them from. */
      pageRead: boolean;
      /** What the site said of who is signed in, where the app could ask. */
      check: Outcome<Checked> | null;
    }
  /** No cookie of the site: not signed in to it in this browser. Nothing was sent. */
  | { kind: "noCookies" }
  /** The extension may not read the site yet. Nothing was read. */
  | { kind: "noLeave" }
  /** The browser would not give the site's cookies. */
  | { kind: "unread"; detail: string }
  /** The app said no, and why. */
  | { kind: "refused"; detail: string }
  | { kind: "problem"; problem: Problem }
);

/** Whether the app is there and takes the token. */
export async function status(): Promise<Reached<null>> {
  const reached = await reach();
  return reached.kind === "done" ? { ...reached, value: null } : reached;
}

/** The sites the app lists, each with whether the extension may read it. */
export async function sites(): Promise<Reached<SiteStanding[]>> {
  const reached = await reach();
  if (reached.kind !== "done") return reached;
  const listed = await listSites(reached.value);
  if (listed.kind !== "ok")
    return { ...reached, kind: "problem", problem: problemOf(listed) };
  const value = await Promise.all(
    listed.value.map(async (site) => ({ ...site, leave: await mayRead(site.site) })),
  );
  return { ...reached, value };
}

/**
 * Send the sessions of the sites named, or of every wanted site, one request
 * each, and keep what came of it. A site the app does not list is sent as one
 * it wants nothing of the page's storage of.
 */
export async function send(names?: readonly string[]): Promise<Reached<SiteResult[]>> {
  const reached = await reach();
  if (reached.kind !== "done") return reached;
  const connection = reached.value;
  const listed = await listSites(connection);
  if (listed.kind !== "ok")
    return { ...reached, kind: "problem", problem: problemOf(listed) };

  const chosen = names
    ? names.map(
        (name) => listed.value.find((site) => site.site === name) ?? unlisted(name),
      )
    : listed.value.filter((site) => site.wanted);
  const results: SiteResult[] = [];
  for (const site of chosen) results.push(await sendOne(connection, site));

  await settings.lastSent.setValue({ at: Date.now(), results });
  return { ...reached, value: results };
}

async function sendOne(
  connection: Connection,
  listed: ListedSite,
): Promise<SiteResult> {
  const { site } = listed;
  if (!(await mayRead(site))) return { site, kind: "noLeave" };

  let session: Awaited<ReturnType<typeof readSession>>;
  try {
    session = await readSession(site, listed.storage);
  } catch (error) {
    return {
      site,
      kind: "unread",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
  if (!session.cookies.length) return { site, kind: "noCookies" };

  const kept = await putSession(connection, site, {
    userAgent: navigator.userAgent,
    cookies: session.cookies,
    storage: session.storage,
  });
  if (kept.kind === "refused") return { site, kind: "refused", detail: kept.detail };
  if (kept.kind !== "ok") return { site, kind: "problem", problem: kept };

  return {
    site,
    kind: "sent",
    cookies: kept.value.cookies,
    missing: kept.value.missing,
    pageRead: session.pageRead,
    check: listed.checks ? await checkSession(connection, site) : null,
  };
}

/** The address and the token, once the app has said that both are right. */
async function reach(): Promise<Reached<Connection>> {
  const address = await settings.address.getValue();
  const connection = await settings.connection();
  if (!connection) return { address, kind: "problem", problem: { kind: "unset" } };
  const greeted = await hello(connection);
  return greeted.kind === "ok"
    ? { address, kind: "done", value: connection }
    : { address, kind: "problem", problem: problemOf(greeted) };
}

/** Whether the extension may read the site and the hosts below it. */
async function mayRead(site: string): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: originsFor(site) });
  } catch {
    // A name no match pattern can be made of.
    return false;
  }
}

function unlisted(site: string): ListedSite {
  return { site, wanted: false, saved: null, storage: [], checks: false };
}

/** A question that is no request for a site's session has no refusal of its own. */
function problemOf(outcome: Exclude<Outcome<unknown>, { kind: "ok" }>): Problem {
  return outcome.kind === "refused"
    ? { kind: "failed", status: outcome.status, detail: outcome.detail }
    : outcome;
}
