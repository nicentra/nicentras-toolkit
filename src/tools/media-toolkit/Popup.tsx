import { useCallback, useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { ask } from "./messages";
import { Results } from "./Results";
import type { Reached, SiteResult } from "./send";
import * as settings from "./settings";
import { problemWords, summary, unfinishedWords, when } from "./words";

/** The tool's block of the popup: how it stands, and "Send sessions". */
export function MediaToolkitPopup() {
  const [standing, setStanding] = useState("Asking the app…");
  const [lastSent, setLastSent] = useState<settings.LastSent | null>(null);
  const [results, setResults] = useState<Reached<SiteResult[]> | null>(null);
  const [sending, setSending] = useState(false);
  const [unfinished, setUnfinished] = useState<settings.Begun | null>(null);

  const askUnfinished = useCallback(() => {
    ask("unfinished").then(setUnfinished, () => setUnfinished(null));
  }, []);

  useEffect(() => {
    ask("status").then(
      (reached) =>
        setStanding(
          reached.kind === "done"
            ? `Connected to Media Toolkit at ${reached.address}.`
            : problemWords(reached.problem, reached.address),
        ),
      () => setStanding("The extension's background script did not answer."),
    );
    settings.lastSent.getValue().then(setLastSent);
    askUnfinished();
    return settings.lastSent.watch(setLastSent);
  }, [askUnfinished]);

  function send() {
    setSending(true);
    setResults(null);
    ask("send")
      .then(setResults, () => setResults(null))
      .finally(() => {
        setSending(false);
        askUnfinished();
      });
  }

  return (
    <section className="tool" aria-labelledby="media-toolkit">
      <h2 id="media-toolkit">Media Toolkit</h2>
      <p role="status">{standing}</p>
      <p>
        {lastSent
          ? `Last sent ${when(lastSent.at / 1000)}: ${summary(lastSent.results)}.`
          : "Nothing sent yet."}
      </p>
      {unfinished && !sending && <p>{unfinishedWords(unfinished)}</p>}
      <div className="actions">
        <button type="button" disabled={sending} onClick={send}>
          Send sessions
        </button>
        <button type="button" onClick={() => browser.runtime.openOptionsPage()}>
          Options
        </button>
      </div>
      <div aria-live="polite">
        {sending && <p>Sending…</p>}
        {results && <Results reached={results} />}
      </div>
    </section>
  );
}
