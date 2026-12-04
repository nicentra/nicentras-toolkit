import { ArrowDownToLine, Plug, Send } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { Problem, Standing, type Tone } from "@/ui/standing";
import { PartHeading, ToolPart, ToolSection } from "@/ui/tool-section";
import { takeAddress } from "./address";
import { ask } from "./messages";
import { Results } from "./Results";
import type { Reached, SiteResult, SiteStanding } from "./send";
import * as settings from "./settings";
import { originsFor, siteOf } from "./sites";
import { problemTone } from "./tones";
import { problemWords, unfinishedWords, when } from "./words";

/** How the connection stands, as the page says it. */
type Said = { tone: Tone; words: string };

/** The tool's section of the options page: where the app is, and its sites. */
export function MediaToolkitOptions() {
  const [address, setAddress] = useState("");
  const [token, setToken] = useState("");
  const [standing, setStanding] = useState<Said>({ tone: "quiet", words: "" });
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
    setStanding({ tone: "busy", words: "Asking the app…" });
    const reached = await ask("status").catch(() => null);
    if (!reached) {
      setStanding({
        tone: "danger",
        words: "The extension's background script did not answer.",
      });
      return;
    }
    setStanding(
      reached.kind === "done"
        ? { tone: "ok", words: `Connected to Media Toolkit at ${reached.address}.` }
        : {
            tone: problemTone(reached.problem),
            words: problemWords(reached.problem, reached.address),
          },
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
        setStanding({
          tone: "quiet",
          words:
            "Not connected yet: paste the address and the token that the app's Settings page shows.",
        });
    })();
  }, [tellStanding, askUnfinished]);

  async function connect(event: FormEvent) {
    event.preventDefault();
    const taken = takeAddress(address);
    if (!taken.ok) {
      setStanding({ tone: "danger", words: taken.reason });
      return;
    }
    if (!token.trim()) {
      setStanding({
        tone: "danger",
        words: "Paste the token that the app's Settings page shows.",
      });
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
    <ToolSection id="media-toolkit" icon={ArrowDownToLine} title="Media Toolkit">
      <ToolPart>
        <p className="max-w-prose text-[0.8rem] leading-relaxed text-muted-foreground">
          Sends the browser's sessions of sites to Media Toolkit, the app on this
          machine that downloads with yt-dlp, so that it can download what needs an
          account. Only a click sends, and only to this machine.
        </p>

        <form
          className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
          onSubmit={connect}
        >
          <Field
            label="Address of the app"
            type="text"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            spellCheck={false}
            className="font-mono text-[0.8rem]"
          />
          <Field
            label="Token"
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            autoComplete="off"
            className="font-mono text-[0.8rem]"
          />
          <Button type="submit" variant="primary">
            <Plug />
            Connect
          </Button>
          <Standing role="status" tone={standing.tone} className="sm:col-span-3">
            {standing.words}
          </Standing>
        </form>
      </ToolPart>

      {sites?.kind === "problem" && (
        <ToolPart>
          <Problem tone={problemTone(sites.problem)}>
            {problemWords(sites.problem, sites.address)}
          </Problem>
        </ToolPart>
      )}
      {sites?.kind === "done" && (
        <>
          <ToolPart className="px-0 pb-3">
            <PartHeading className="px-(--part-x)">Sent by "Send sessions"</PartHeading>
            {wanted.length ? (
              <SiteList sites={wanted} sending={sending} onSend={send} />
            ) : (
              <p className="px-(--part-x) text-[0.8rem] text-muted-foreground">
                None yet: a site is sent with the others once it was sent by itself.
              </p>
            )}
            <div className="flex justify-end px-(--part-x)">
              <Button
                type="button"
                variant="primary"
                disabled={sending || !wanted.length}
                onClick={() => send()}
              >
                <Send />
                Send sessions
              </Button>
            </div>
          </ToolPart>

          {others.length > 0 && (
            <ToolPart className="px-0 pb-1">
              <PartHeading className="px-(--part-x)">
                Other sites the app can use
              </PartHeading>
              <SiteList sites={others} sending={sending} onSend={send} />
            </ToolPart>
          )}

          <ToolPart>
            <form
              className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
              onSubmit={sendTyped}
            >
              <Field
                label="Another site"
                type="text"
                value={typed}
                placeholder="example.com"
                onChange={(event) => setTyped(event.target.value)}
                spellCheck={false}
                className="font-mono text-[0.8rem]"
              />
              <Button type="submit" variant="subtle" disabled={sending}>
                <Send />
                Send this site
              </Button>
              {typedNote && (
                <Standing role="alert" tone="danger" className="sm:col-span-2">
                  {typedNote}
                </Standing>
              )}
            </form>
          </ToolPart>
        </>
      )}

      <ToolPart aria-live="polite">
        {sending && <Standing tone="busy">Sending…</Standing>}
        {unfinished && !sending && (
          <Standing tone="warn">{unfinishedWords(unfinished)}</Standing>
        )}
        {results && <Results reached={results} />}
      </ToolPart>
    </ToolSection>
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
    <ul className="divide-y divide-white/[0.04]">
      {sites.map((site) => (
        <li
          key={site.site}
          className="flex flex-wrap items-center gap-x-4 gap-y-2 px-(--part-x) py-2.5"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <span className="block truncate font-mono text-[0.8rem] text-foreground">
              {site.site}
            </span>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.78rem] text-muted-foreground">
              <span>
                {site.saved === null
                  ? "No session yet."
                  : `Last session ${when(site.saved)}.`}
              </span>
              <Badge variant={site.leave ? "ok" : "muted"}>
                {site.leave ? "May be read." : "No leave to read it yet."}
              </Badge>
            </div>
          </div>
          <Button
            type="button"
            variant="subtle"
            size="sm"
            aria-label={`Send ${site.site}`}
            disabled={sending}
            onClick={() => onSend([site.site])}
          >
            <Send />
            Send
          </Button>
        </li>
      ))}
    </ul>
  );
}
