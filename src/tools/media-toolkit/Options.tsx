import { Plug, Send, UserCheck } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useId, useState } from "react";
import { browser } from "wxt/browser";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { FieldReason } from "@/ui/field-reason";
import { FoundFlag, FoundSettingsRow } from "@/ui/found-rows";
import { Input } from "@/ui/input";
import { DIVIDED_SHOWN, Found } from "@/ui/search";
import { SettingsRow } from "@/ui/section-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/select";
import { Problem, Standing, type Tone } from "@/ui/standing";
import { ToolGroup } from "@/ui/tool-group";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import { cn, tw } from "@/ui/utils";
import { leaveFor, takeAddress } from "./address";
import { ask } from "./messages";
import { Results } from "./Results";
import type { Reached, SiteResult, SiteStanding, Unfinished } from "./send";
import * as settings from "./settings";
import { originsFor, siteOf } from "./sites";
import type { Stores } from "./stores";
import { answerTone, checkTone, problemTone, waitingTone } from "./tones";
import { MEDIA_TOOLKIT } from "./tool";
import { useSwitches } from "./use-settings";
import {
  answerWords,
  checkWords,
  lackingWords,
  problemWords,
  storeChoiceWords,
  storesWords,
  unfinishedWords,
  waitingWords,
  when,
} from "./words";

/** How the connection stands, as the page says it. */
type Said = { tone: Tone; words: string };

/** The face of what is typed as code, an address, a token or a host: the app's `MONO`. */
const MONO = tw`font-mono text-xs-plus`;

/** The tool's section of the options page: where the app is, and its sites. */
export function MediaToolkitOptions() {
  const ids = useId();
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
  const [unfinished, setUnfinished] = useState<Unfinished | null>(null);
  const [waiting, setWaiting] = useState<Record<string, settings.ToSend>>({});
  const { kept: switches, change } = useSwitches();
  const [switchNote, setSwitchNote] = useState("");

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

  // The sites that wait to be sent by themselves, and why.
  useEffect(() => {
    settings.toSend.getValue().then(setWaiting, () => undefined);
    return settings.toSend.watch((kept) => setWaiting(kept ?? {}));
  }, []);

  // Sent by itself meanwhile: the app lists the site's new session.
  useEffect(
    () =>
      settings.lastSent.watch((sent) => {
        if (sent?.byItself) listSites();
      }),
    [listSites],
  );

  /** Keep whether sites are sent by themselves, and have the background script do so. */
  function sendOnChange(on: boolean) {
    setSwitchNote("");
    change({ sendOnChange: on }).then(
      () =>
        ask("followSwitch").catch(() =>
          setSwitchNote("The extension's background script did not answer."),
        ),
      () => setSwitchNote("The change could not be kept."),
    );
  }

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

  /**
   * Keep the address and the token, and ask the app whether both are right.
   * Leave to reach the address is asked first, from the click itself: Firefox
   * asks the owner only for a request that a click made, and nothing may be
   * awaited before it. It asks nothing where the leave is given already, as it
   * is for this machine.
   */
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
    await browser.permissions
      .request({ origins: leaveFor(taken.address) })
      .catch(() => false);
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
   * nothing was checked is said there until the next check or sending. Where
   * the app refused, the sites are listed again: it may keep no session of
   * the site any more, and the row then says so, without the answer of the
   * session that is gone.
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
          if (checked.kind === "ok") {
            setAnswers((kept) => ({ ...kept, [site]: checked.value }));
            return;
          }
          say({
            tone: checkTone(checked),
            words: checkWords(checked, reached.address),
          });
          if (checked.kind === "refused") listSites();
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
  const siteList = {
    sending,
    onSend: send,
    answers,
    missed,
    waiting,
    address: sites?.address ?? address,
    checking,
    notes,
    onCheck: check,
    onChoose: choose,
  };

  return (
    <ToolSection tool={MEDIA_TOOLKIT} ready={sites !== null && switches !== null}>
      <form onSubmit={connect}>
        <ToolGroup
          id="connection"
          saying={standing.tone === "danger" || standing.tone === "warn"}
        >
          <FoundSettingsRow
            labelId={`${ids}-address-label`}
            htmlFor={`${ids}-address`}
            label="Address of the app"
          >
            <Input
              id={`${ids}-address`}
              type="text"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              spellCheck={false}
              className={MONO}
            />
          </FoundSettingsRow>
          <FoundSettingsRow
            labelId={`${ids}-token-label`}
            htmlFor={`${ids}-token`}
            label="Token"
          >
            <Input
              id={`${ids}-token`}
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              autoComplete="off"
              className={MONO}
            />
          </FoundSettingsRow>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
            <Standing as="output" tone={standing.tone} className="min-w-0 flex-1">
              {standing.words}
            </Standing>
            <Button type="submit">
              <Plug />
              Connect
            </Button>
          </div>
        </ToolGroup>
      </form>

      {switches && (
        <ToolGroup id="by-itself" title="Sending by itself">
          <FoundFlag
            label="Send a site again when its session changes"
            help='The sites sent by "Send sessions" are sent again by themselves when their session changes in this browser, about a minute after the change. This opens no tab and checks nothing. While it is off, only a click sends.'
            on={switches.sendOnChange}
            onChange={sendOnChange}
          />
        </ToolGroup>
      )}

      {sites?.kind === "problem" && (
        <ToolPart>
          <Problem tone={problemTone(sites.problem)}>
            {problemWords(sites.problem, sites.address)}
          </Problem>
        </ToolPart>
      )}
      {sites?.kind === "done" && (
        <ToolGroup id="sent" title='Sent by "Send sessions"'>
          {wanted.length ? (
            <SiteList sites={wanted} {...siteList} />
          ) : (
            <p className="px-5 py-4 text-xs-plus text-muted-foreground">
              None yet: a site is sent with the others once you have sent it alone.
            </p>
          )}
          <div className="flex justify-end px-5 py-4">
            <Button
              type="button"
              disabled={sending || !wanted.length}
              onClick={() => send()}
            >
              <Send />
              Send sessions
            </Button>
          </div>
        </ToolGroup>
      )}
      {sites?.kind === "done" && others.length > 0 && (
        <ToolGroup id="other-sites" title="Other sites the app can use">
          <SiteList sites={others} {...siteList} />
        </ToolGroup>
      )}
      {sites?.kind === "done" && (
        <ToolGroup id="another-site">
          <FoundSettingsRow
            labelId={`${ids}-another-label`}
            htmlFor={`${ids}-another`}
            label="Another site"
            controlClassName="space-y-2"
          >
            <form className="flex flex-wrap items-center gap-2" onSubmit={sendTyped}>
              <Input
                id={`${ids}-another`}
                type="text"
                value={typed}
                placeholder="example.com"
                onChange={(event) => setTyped(event.target.value)}
                spellCheck={false}
                aria-describedby={typedNote ? `${ids}-another-reason` : undefined}
                className={cn("min-w-0 flex-1 basis-40", MONO)}
              />
              <Button type="submit" variant="subtle" disabled={sending}>
                <Send />
                Send this site
              </Button>
            </form>
            <FieldReason id={`${ids}-another-reason`} size="sm">
              {typedNote}
            </FieldReason>
          </FoundSettingsRow>
        </ToolGroup>
      )}

      <ToolPart aria-live="polite">
        {switchNote && <Standing tone="danger">{switchNote}</Standing>}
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
  waiting,
  address,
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
  /** The sites that wait to be sent by themselves. */
  waiting: Record<string, settings.ToSend>;
  /** The app's address. */
  address: string;
  /** The sites being checked now. */
  checking: string[];
  /** Why a site's check came to nothing, by site. */
  notes: Record<string, Said>;
  onCheck: (site: string) => void;
  /** Read a site from another of the stores that have its cookies. */
  onChoose: (site: string, store: string) => void;
}) {
  const ids = useId();
  return (
    <ul className={DIVIDED_SHOWN}>
      {sites.map((site) => {
        const busy = checking.includes(site.site);
        const answer = answers[site.site];
        const note = notes[site.site];
        const lacks = lackingWords(site, missed[site.site]);
        const waits = waiting[site.site];
        return (
          // The page's search finds a site by its name.
          <Found as="li" key={site.site} words={[site.site]}>
            {/* A row named by its site, which has several controls. */}
            <SettingsRow
              labelId={`${ids}-${site.site}`}
              label={site.site}
              beside={
                <Badge variant={site.leave ? "ok" : "muted"}>
                  {site.leave ? "May be read." : "No leave to read it yet."}
                </Badge>
              }
              help={
                site.saved === null
                  ? "No session yet."
                  : `Last session ${when(site.saved)}.`
              }
              under={
                <div className="mt-1.5 space-y-1.5">
                  {waits && (
                    <Standing tone={waitingTone(waits)}>
                      {waitingWords(waits, address)}
                    </Standing>
                  )}
                  {lacks && <Standing tone="warn">{lacks}</Standing>}
                  {site.stores && (
                    <StoreOfSite
                      site={site.site}
                      stores={site.stores}
                      onChoose={onChoose}
                    />
                  )}
                  <div aria-live="polite" className="space-y-1.5">
                    {busy ? (
                      <Standing tone="busy">
                        Asking {site.site} who is signed in…
                      </Standing>
                    ) : (
                      <>
                        {note && <Standing tone={note.tone}>{note.words}</Standing>}
                        {answer && (
                          <Standing tone={answerTone(answer)}>
                            {answerWords(answer, when(answer.at / 1000))}
                          </Standing>
                        )}
                      </>
                    )}
                  </div>
                </div>
              }
              controlClassName="flex flex-wrap items-start gap-2"
            >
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
            </SettingsRow>
          </Found>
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
        <div className="flex flex-wrap items-center gap-2 text-xs-plus text-muted-foreground">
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
        >
          {words}
        </Standing>
      ))}
    </>
  );
}
