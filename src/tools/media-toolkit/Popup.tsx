import { ArrowDownToLine, Send, Settings } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { Button } from "@/ui/button";
import { Standing, type Tone } from "@/ui/standing";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import { ask } from "./messages";
import { Results } from "./Results";
import type { Reached, SiteResult } from "./send";
import * as settings from "./settings";
import { keptAnswersTone, problemTone } from "./tones";
import {
  keptAnswersWords,
  problemWords,
  summary,
  unfinishedWords,
  when,
} from "./words";

/**
 * The tool's block of the popup: how it stands, how the kept answers stand,
 * and "Send sessions".
 */
export function MediaToolkitPopup() {
  const [standing, setStanding] = useState<{ tone: Tone; words: string }>({
    tone: "busy",
    words: "Asking the app…",
  });
  const [lastSent, setLastSent] = useState<settings.LastSent | null>(null);
  const [results, setResults] = useState<Reached<SiteResult[]> | null>(null);
  const [sending, setSending] = useState(false);
  const [unfinished, setUnfinished] = useState<settings.Begun | null>(null);
  const [answers, setAnswers] = useState<Record<string, settings.Answer>>({});

  const askUnfinished = useCallback(() => {
    ask("unfinished").then(setUnfinished, () => setUnfinished(null));
  }, []);

  useEffect(() => {
    ask("status").then(
      (reached) =>
        setStanding(
          reached.kind === "done"
            ? { tone: "ok", words: `Connected to Media Toolkit at ${reached.address}.` }
            : {
                tone: problemTone(reached.problem),
                words: problemWords(reached.problem, reached.address),
              },
        ),
      () =>
        setStanding({
          tone: "danger",
          words: "The extension's background script did not answer.",
        }),
    );
    void settings.lastSent.getValue().then(setLastSent);
    askUnfinished();
    return settings.lastSent.watch(setLastSent);
  }, [askUnfinished]);

  // Each site's last answer, as it is kept: nothing is asked for it, and a
  // check made on the options page, or the sending's, shows as it is kept.
  useEffect(() => {
    settings.answers.getValue().then(setAnswers, () => undefined);
    return settings.answers.watch((kept) => setAnswers(kept ?? {}));
  }, []);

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
    <ToolSection
      id="media-toolkit"
      icon={ArrowDownToLine}
      title="Media Toolkit"
      compact
    >
      <ToolPart>
        <Standing as="output" tone={standing.tone}>
          {standing.words}
        </Standing>
        <p className="text-xs-plus text-muted-foreground">
          {lastSent
            ? `Last sent ${when(lastSent.at / 1000)}: ${summary(lastSent.results)}.`
            : "Nothing sent yet."}
        </p>
        <KeptAnswers answers={answers} />
        {unfinished && !sending && (
          <Standing tone="warn">{unfinishedWords(unfinished)}</Standing>
        )}
        <div className="flex gap-2">
          <Button type="button" className="flex-1" disabled={sending} onClick={send}>
            <Send />
            Send sessions
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => browser.runtime.openOptionsPage()}
          >
            <Settings />
            Options
          </Button>
        </div>
      </ToolPart>
      <ToolPart aria-live="polite">
        {sending && <Standing tone="busy">Sending…</Standing>}
        {results && <Results reached={results} />}
      </ToolPart>
    </ToolSection>
  );
}

/**
 * How the kept answers stand, in a line or two: the sites that were not
 * signed in when last checked, and those that could not tell, each line in
 * the tone of its answer. Where every answer is "signed in", one quiet line
 * of those sites; where none is kept, nothing.
 */
function KeptAnswers({ answers }: { answers: Record<string, settings.Answer> }) {
  const line = (signedIn: boolean | null) => ({
    signedIn,
    sites: Object.entries(answers)
      .filter(([, answer]) => answer.signedIn === signedIn)
      .map(([site]) => site)
      .toSorted(),
  });
  const amiss = [line(false), line(null)].filter(({ sites }) => sites.length);
  const lines = (amiss.length ? amiss : [line(true)]).filter(
    ({ sites }) => sites.length,
  );
  if (!lines.length) return null;
  return (
    <div className="space-y-1.5">
      {lines.map(({ signedIn, sites }) => (
        <Standing key={String(signedIn)} tone={keptAnswersTone(signedIn)}>
          {keptAnswersWords(signedIn, sites)}
        </Standing>
      ))}
    </div>
  );
}
