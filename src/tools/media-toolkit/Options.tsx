import { type FormEvent, useCallback, useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { takeAddress } from "./address";
import { ask } from "./messages";
import { Results } from "./Results";
import type { Reached, SiteResult, SiteStanding } from "./send";
import * as settings from "./settings";
import { originsFor, siteOf } from "./sites";
import { problemWords, unfinishedWords, when } from "./words";

/** The tool's section of the options page: where the app is, and its sites. */
export function MediaToolkitOptions() {
  const [address, setAddress] = useState("");
  const [token, setToken] = useState("");
  const [standing, setStanding] = useState("");
  const [sites, setSites] = useState<Reached<SiteStanding[]> | null>(null);
  const [results, setResults] = useState<Reached<SiteResult[]> | null>(null);
  const [sending, setSending] = useState(false);
  const [typed, setTyped] = useState("");
  const [typedNote, setTypedNote] = useState("");
  const [unfinished, setUnfinished] = useState<settings.Begun | null>(null);

  const askUnfinished = useCallback(() => {
    ask("unfinished").then(setUnfinished, () => setUnfinished(null));
  }, []);

  const listSites = useCallback(() => {
    ask("sites").then(setSites, () => setSites(null));
  }, []);

  const tellStanding = useCallback(async () => {
    setStanding("Asking the app…");
    const reached = await ask("status").catch(() => null);
    if (!reached) {
      setStanding("The extension's background script did not answer.");
      return;
    }
    setStanding(
      reached.kind === "done"
        ? `Connected to Media Toolkit at ${reached.address}.`
        : problemWords(reached.problem, reached.address),
    );
    if (reached.kind === "done") listSites();
  }, [listSites]);

  useEffect(() => {
    void (async () => {
      const [where, secret] = await Promise.all([
        settings.address.getValue(),
        settings.token.getValue(),
      ]);
      setAddress(where);
      setToken(secret);
      if (secret) {
        // Without a token, no sending can have begun.
        askUnfinished();
        await tellStanding();
      } else
        setStanding(
          "Not connected yet: paste the address and the token that the app's Settings page shows.",
        );
    })();
  }, [tellStanding, askUnfinished]);

  async function connect(event: FormEvent) {
    event.preventDefault();
    const taken = takeAddress(address);
    if (!taken.ok) {
      setStanding(taken.reason);
      return;
    }
    if (!token.trim()) {
      setStanding("Paste the token that the app's Settings page shows.");
      return;
    }
    setAddress(taken.address);
    await settings.address.setValue(taken.address);
    await settings.token.setValue(token.trim());
    setSites(null);
    await tellStanding();
  }

  /**
   * Send the sites named, or every wanted one. Leave to read those that lack
   * it is asked first, from the click itself: Firefox asks the owner only for
   * a request that a click made, and nothing may be awaited before it.
   */
  function send(names?: string[]) {
    const listed = sites?.kind === "done" ? sites.value : [];
    const chosen =
      names ?? listed.filter((site) => site.wanted).map((site) => site.site);
    const lacking = chosen.filter(
      (name) => !listed.some((site) => site.site === name && site.leave),
    );
    const leave = lacking.length
      ? browser.permissions.request({ origins: lacking.flatMap(originsFor) })
      : Promise.resolve(true);

    setSending(true);
    setResults(null);
    leave
      .catch(() => false)
      .then(() => ask("send", names ? { sites: names } : {}))
      .then(setResults, () => setResults(null))
      .finally(() => {
        setSending(false);
        listSites();
        askUnfinished();
      });
  }

  function sendTyped(event: FormEvent) {
    event.preventDefault();
    const site = siteOf(typed);
    if (!site) {
      setTypedNote(
        `"${typed.trim()}" is no site: type a host name, such as example.com.`,
      );
      return;
    }
    setTypedNote("");
    setTyped(site);
    send([site]);
  }

  const listed = sites?.kind === "done" ? sites.value : [];
  const wanted = listed.filter((site) => site.wanted);
  const others = listed.filter((site) => !site.wanted);

  return (
    <section className="tool" aria-labelledby="media-toolkit">
      <h2 id="media-toolkit">Media Toolkit</h2>
      <p>
        Sends the browser's sessions of sites to Media Toolkit, the app on this machine
        that downloads with yt-dlp, so that it can download what needs an account. Only
        a click sends, and only to this machine.
      </p>

      <form className="connect" onSubmit={connect}>
        <label>
          Address of the app
          <input
            type="text"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            spellCheck={false}
          />
        </label>
        <label>
          Token
          <input
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            autoComplete="off"
          />
        </label>
        <button type="submit">Connect</button>
        <p role="status">{standing}</p>
      </form>

      {sites?.kind === "problem" && (
        <p role="alert">{problemWords(sites.problem, sites.address)}</p>
      )}
      {sites?.kind === "done" && (
        <>
          <h3>Sent by "Send sessions"</h3>
          {wanted.length ? (
            <SiteList sites={wanted} sending={sending} onSend={send} />
          ) : (
            <p>None yet: a site is sent with the others once it was sent by itself.</p>
          )}
          <button
            type="button"
            disabled={sending || !wanted.length}
            onClick={() => send()}
          >
            Send sessions
          </button>

          {others.length > 0 && (
            <>
              <h3>Other sites the app can use</h3>
              <SiteList sites={others} sending={sending} onSend={send} />
            </>
          )}

          <form className="another" onSubmit={sendTyped}>
            <label>
              Another site
              <input
                type="text"
                value={typed}
                placeholder="example.com"
                onChange={(event) => setTyped(event.target.value)}
                spellCheck={false}
              />
            </label>
            <button type="submit" disabled={sending}>
              Send this site
            </button>
            {typedNote && <p role="alert">{typedNote}</p>}
          </form>
        </>
      )}

      <div aria-live="polite">
        {sending && <p>Sending…</p>}
        {unfinished && !sending && <p>{unfinishedWords(unfinished)}</p>}
        {results && <Results reached={results} />}
      </div>
    </section>
  );
}

function SiteList({
  sites,
  sending,
  onSend,
}: {
  sites: SiteStanding[];
  sending: boolean;
  onSend: (names: string[]) => void;
}) {
  return (
    <ul className="sites">
      {sites.map((site) => (
        <li key={site.site}>
          <span className="site">{site.site}</span>
          <span>
            {site.saved === null
              ? "No session yet."
              : `Last session ${when(site.saved)}.`}
          </span>
          <span>{site.leave ? "May be read." : "No leave to read it yet."}</span>
          <button
            type="button"
            aria-label={`Send ${site.site}`}
            disabled={sending}
            onClick={() => onSend([site.site])}
          >
            Send
          </button>
        </li>
      ))}
    </ul>
  );
}
