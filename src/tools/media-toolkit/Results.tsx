import type { Reached, SiteResult } from "./send";
import { problemWords, resultWords } from "./words";

/** What came of a sending, site by site, as the popup and the options page show it. */
export function Results({ reached }: { reached: Reached<SiteResult[]> }) {
  if (reached.kind === "problem") {
    return <p role="alert">{problemWords(reached.problem, reached.address)}</p>;
  }
  if (!reached.value.length) {
    return <p>The app wants no site's session yet. Send one from the options page.</p>;
  }
  return (
    <ul className="results" aria-label="What came of it">
      {reached.value.map((result) => (
        <li key={result.site}>
          <strong>{result.site}</strong>
          {resultWords(result, reached.address).map((sentence) => (
            <span key={sentence}> {sentence}</span>
          ))}
        </li>
      ))}
    </ul>
  );
}

/** A moment the app or the extension gave, in seconds, as the browser writes dates. */
export function when(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString();
}
