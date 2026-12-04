import { ArrowDownToLine, Send, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { Button } from "@/ui/button";
import { Standing, type Tone } from "@/ui/standing";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import { ask } from "./messages";
import { Results, when } from "./Results";
import type { Reached, SiteResult } from "./send";
import * as settings from "./settings";
import { problemTone } from "./tones";
import { problemWords, summary } from "./words";

/** The tool's block of the popup: how it stands, and "Send sessions". */
export function MediaToolkitPopup() {
  const [standing, setStanding] = useState<{ tone: Tone; words: string }>({
    tone: "busy",
    words: "Asking the app…",
  });
  const [lastSent, setLastSent] = useState<settings.LastSent | null>(null);
  const [results, setResults] = useState<Reached<SiteResult[]> | null>(null);
  const [sending, setSending] = useState(false);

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
    settings.lastSent.getValue().then(setLastSent);
    return settings.lastSent.watch(setLastSent);
  }, []);

  function send() {
    setSending(true);
    setResults(null);
    ask("send")
      .then(setResults, () => setResults(null))
      .finally(() => setSending(false));
  }

  return (
    <ToolSection
      id="media-toolkit"
      icon={ArrowDownToLine}
      title="Media Toolkit"
      compact
    >
      <ToolPart>
        <Standing role="status" tone={standing.tone}>
          {standing.words}
        </Standing>
        <p className="text-[0.78rem] text-muted-foreground">
          {lastSent
            ? `Last sent ${when(lastSent.at / 1000)}: ${summary(lastSent.results)}.`
            : "Nothing sent yet."}
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="primary"
            className="flex-1"
            disabled={sending}
            onClick={send}
          >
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
