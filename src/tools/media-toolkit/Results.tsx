import { Problem, Standing, ToneIcon } from "@/ui/standing";
import type { Reached, SiteResult } from "./send";
import { problemTone, resultTone } from "./tones";
import { problemWords, resultWords } from "./words";

/** What came of a sending, site by site, as the popup and the options page show it. */
export function Results({ reached }: { reached: Reached<SiteResult[]> }) {
  if (reached.kind === "problem") {
    return (
      <Problem tone={problemTone(reached.problem)}>
        {problemWords(reached.problem, reached.address)}
      </Problem>
    );
  }
  if (!reached.value.length) {
    return (
      <Standing tone="quiet">
        The app wants no site's session yet. Send one from the options page.
      </Standing>
    );
  }
  return (
    <ul className="space-y-2.5" aria-label="What came of it">
      {reached.value.map((result) => (
        <li
          key={result.site}
          className="flex items-start gap-2 text-[0.8rem] leading-relaxed"
        >
          <ToneIcon tone={resultTone(result)} />
          <div className="min-w-0 text-foreground/90">
            <strong className="font-mono font-medium text-foreground">
              {result.site}
            </strong>
            {resultWords(result, reached.address).map((sentence) => (
              <span key={sentence}> {sentence}</span>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A moment the app or the extension gave, in seconds, as the browser writes dates. */
export function when(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString();
}
