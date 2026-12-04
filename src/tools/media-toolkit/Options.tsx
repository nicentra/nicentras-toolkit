import { ArrowDownToLine, Plug, Send, UserCheck } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/select";
import { Problem, Standing, type Tone } from "@/ui/standing";
import { PartHeading, ToolPart, ToolSection } from "@/ui/tool-section";
import { takeAddress } from "./address";
import { ask } from "./messages";
import { Results } from "./Results";
import type { Reached, SiteResult, SiteStanding } from "./send";
import * as settings from "./settings";
import { originsFor, siteOf } from "./sites";
import type { Stores } from "./stores";
import { answerTone, checkTone, problemTone } from "./tones";
import {
  answerWords,
  checkWords,
  missingWords,
  problemWords,
  storeChoiceWords,
  storesWords,
  unfinishedWords,
  when,
} from "./words";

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
  const [answers, setAnswers] = useState<Record<string, settings.Answer>>({});
  const [missed, setMissed] = useState<Record<string, settings.Missed>>({});
  const [checking, setChecking] = useState<string[]>([]);
  const [notes, setNotes] = useState<Record<string, Said>>({});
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

  // Each site's last answer, as the background script keeps it: after a
  // sending and after a check, here or in another page of the extension.
  useEffect(() => {
    settings.answers.getValue().then(setAnswers, () => undefined);
    return settings.answers.watch((kept) => setAnswers(kept ?? {}));
  }, []);

  // What the last sending of each site missed of its page, kept likewise.
  useEffect(() => {
    settings.missed.getValue().then(setMissed, () => undefined);
    return settings.missed.watch((kept) => setMissed(kept ?? {}));
  }, []);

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
    setNotes({});
    leave
      .catch(() => false)
      .then(() => ask("send", names ? { sites: names } : {}))
      .then(setResults, () => setResults(null))
      .finally(() => {
        setSending(false);
        listSites();
        settings.answers.getValue().then(setAnswers, () => undefined);
        settings.missed.getValue().then(setMissed, () => undefined);
        askUnfinished();
      });
  }

  /**
   * Have the app ask the site who is signed in with the session it keeps. The
   * answer is kept by the background script and shown in the site's row; why
   * nothing was checked is said there until the next check or sending.
   */
  function check(site: string) {
    const say = (said: Said) => setNotes((notes) => ({ ...notes, [site]: said }));
    setChecking((sites) => [...sites, site]);
    setNotes(({ [site]: _, ...others }) => others);
    ask("check", { site })
      .then(
        (reached) => {
          if (reached.kind === "problem") {
            say({
              tone: problemTone(reached.problem),
              words: problemWords(reached.problem, reached.address),
            });
            return;
          }
          const checked = reached.value;
          if (checked.kind === "ok")
            setAnswers((kept) => ({ ...kept, [site]: checked.value }));
          else
            say({
              tone: checkTone(checked),
              words: checkWords(checked, reached.address),
            });
        },
        () =>
          say({
            tone: "danger",
            words: "The extension's background script did not answer.",
          }),
      )
      .finally(() => setChecking((sites) => sites.filter((other) => other !== site)));
  }

  /**
   * Read the site from `store` from now on, where it has cookies in more than
   * one. The background script reads the choice when it sends.
   */
  function choose(site: string, store: string) {
    setSites((listed) =>
      listed?.kind === "done"
        ? {
            ...listed,
            value: listed.value.map((standing) =>
              standing.site === site && standing.stores
                ? { ...standing, stores: chosen(standing.stores, store) }
                : standing,
            ),
          }
        : listed,
    );
    void (async () => {
      const kept = await settings.chosenStores.getValue();
      await settings.chosenStores.setValue({ ...kept, [site]: store });
      listSites();
    })();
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
              <SiteList
                sites={wanted}
                sending={sending}
                onSend={send}
                answers={answers}
                missed={missed}
                checking={checking}
                notes={notes}
                onCheck={check}
                onChoose={choose}
              />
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
              <SiteList
                sites={others}
                sending={sending}
                onSend={send}
                answers={answers}
                missed={missed}
                checking={checking}
                notes={notes}
                onCheck={check}
                onChoose={choose}
              />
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
  answers,
  missed,
  checking,
  notes,
  onCheck,
  onChoose,
}: {
  sites: SiteStanding[];
  sending: boolean;
  onSend: (names: string[]) => void;
  /** Each site's last answer of who is signed in. */
  answers: Record<string, settings.Answer>;
  /** What the last sending of each site missed of its page. */
  missed: Record<string, settings.Missed>;
  /** The sites being checked now. */
  checking: string[];
  /** Why a site's check came to nothing, by site. */
  notes: Record<string, Said>;
  onCheck: (site: string) => void;
  /** Read a site from another of the stores that have its cookies. */
  onChoose: (site: string, store: string) => void;
}) {
  return (
    <ul className="divide-y divide-white/[0.04]">
      {sites.map((site) => {
        const busy = checking.includes(site.site);
        const answer = answers[site.site];
        const note = notes[site.site];
        // Said of the session it is about alone: one the app got from
        // elsewhere since has another `saved`.
        const lacking = missed[site.site];
        const lacks = lacking && site.saved !== null && lacking.saved === site.saved;
        return (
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
              {lacks && (
                <Standing tone="warn" className="text-[0.78rem]">
                  {missingWords(
                    site.site,
                    lacking.missing,
                    lacking.page,
                    lacking.container,
                  )}
                </Standing>
              )}
              {site.stores && (
                <StoreOfSite
                  site={site.site}
                  stores={site.stores}
                  onChoose={onChoose}
                />
              )}
              <div aria-live="polite" className="space-y-1">
                {busy ? (
                  <Standing tone="busy" className="text-[0.78rem]">
                    Asking {site.site} who is signed in…
                  </Standing>
                ) : (
                  <>
                    {note && (
                      <Standing tone={note.tone} className="text-[0.78rem]">
                        {note.words}
                      </Standing>
                    )}
                    {answer && (
                      <Standing tone={answerTone(answer)} className="text-[0.78rem]">
                        {answerWords(answer, when(answer.at / 1000))}
                      </Standing>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {/* Only a site the app can ask, and has a session of, is checked. */}
              {site.checks && site.saved !== null && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Check ${site.site}`}
                  disabled={sending || busy}
                  onClick={() => onCheck(site.site)}
                >
                  <UserCheck />
                  Check
                </Button>
              )}
              <Button
                type="button"
                variant="subtle"
                size="sm"
                aria-label={`Send ${site.site}`}
                disabled={sending || busy}
                onClick={() => onSend([site.site])}
              >
                <Send />
                Send
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** A site's stores as the choice in its row shows them, the one read from chosen. */
function chosen(stores: Stores, store: string): Stores {
  const read = stores.having.find((having) => having.id === store) ?? stores.read;
  return { ...stores, read, passedOver: null };
}

/**
 * Which cookie store a site is read from: a choice where more than one has its
 * cookies, the container where it is one, and a choice that is not followed.
 */
function StoreOfSite({
  site,
  stores,
  onChoose,
}: {
  site: string;
  stores: Stores;
  onChoose: (site: string, store: string) => void;
}) {
  const said = storesWords(site, stores);
  const choices = Object.fromEntries(
    stores.having.map((store) => [store.id, storeChoiceWords(store.container)]),
  );
  return (
    <>
      {stores.having.length > 1 && stores.read && (
        <div className="flex flex-wrap items-center gap-2 text-[0.78rem] text-muted-foreground">
          <span>Read from</span>
          <Select
            items={choices}
            value={stores.read.id}
            onValueChange={(next) => {
              if (typeof next === "string" && next in choices) onChoose(site, next);
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label={`Read ${site} from`}
              className="min-w-36"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(choices).map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {said.map((words, index) => (
        <Standing
          key={words}
          tone={index === said.length - 1 && stores.passedOver ? "warn" : "quiet"}
          className="text-[0.78rem]"
        >
          {words}
        </Standing>
      ))}
    </>
  );
}
