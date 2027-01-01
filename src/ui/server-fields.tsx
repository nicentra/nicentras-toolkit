// A server of the owner's on the options page, which has an address and a key
// (EH nHanced's LANraragi, Shoko nHanced's Shoko): its two fields, each kept on
// leaving it; the leave to reach its address where Firefox has not given it;
// and the test of the connection, which has it asked.
import { Plug } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { browser } from "wxt/browser";
import { leaveFor, takeAddress } from "@/server/address";
import type { Asked } from "@/server/asked";
import { Button } from "@/ui/button";
import { FieldReason } from "@/ui/field-reason";
import { FoundSettingsRow } from "@/ui/found-rows";
import { Input } from "@/ui/input";
import { Problem, Standing, type Tone } from "@/ui/standing";
import { useDrafts } from "@/ui/use-drafts";
import type { Store } from "@/ui/use-kept-value";
import { useReach } from "@/ui/use-reach";
import { tw } from "@/ui/utils";
import { when } from "@/ui/when";

/** The face of what is typed as an address: the app's `MONO`. */
const MONO = tw`font-mono text-xs-plus`;

/** Where the server is, which is nowhere until the owner says so, and its key. */
export type ServerSettings = { url: string; apiKey: string };

/** What an asking of the server said: whether it answered, in words. */
export type Said = { connected: boolean; words: string };

/** What the extension's background script did not do, where it did not answer. */
const NO_ANSWER = "The extension's background script did not answer.";

export type ServerOptions = {
  /** What it is called: "LANraragi". */
  name: string;
  /** An address as it has one where it was installed as its documentation says. */
  example: string;
  /** Where its settings are kept: a module's constant. */
  store: Store<ServerSettings>;
  /** Keep changes of them. */
  keep: (changes: Partial<ServerSettings>) => Promise<void>;
  /** Have the background script ask it now. */
  ask: () => Promise<Said>;
  /** Where a change that could not be kept is said. */
  onFailed: (words: string) => void;
  /**
   * Origins that the tool lacks Firefox's leave for, beside the server's: the
   * test of the connection asks for them in the same question.
   */
  alongside?: readonly string[];
};

/** The server's settings and its asking, for `ServerFields` and what else asks it. */
export function useServer({
  name,
  example,
  store,
  keep,
  ask,
  onFailed,
  alongside = [],
}: ServerOptions) {
  const { kept, drafts, setDrafts } = useDrafts<ServerSettings>(store);
  const [refusal, setRefusal] = useState("");
  const [reach, askReach] = useReach(kept?.url || undefined);
  const [answer, setAnswer] = useState<{ tone: Tone; words: string } | null>(null);
  const [asking, setAsking] = useState(false);

  /** What the address's field holds, by the rule for one. */
  const taken = (typed: string) =>
    takeAddress(typed, "", {
      example,
      credentials: "Leave the user name and the password out of the address.",
    });

  /** Keep what a field holds, and forget what an answer said of what it held before. */
  function keepField(field: keyof ServerSettings) {
    if (!kept || !drafts) return;
    let value = drafts[field].trim();
    if (field === "url") {
      const address = taken(drafts.url);
      setRefusal(address.ok ? "" : address.reason);
      if (!address.ok) return;
      value = address.url;
    }
    setDrafts({ ...drafts, [field]: value });
    if (value === kept[field]) return;
    setAnswer(null);
    keep({ [field]: value }).catch(() => onFailed("The change could not be kept."));
  }

  /**
   * Have the server asked now, with the fields as they stand. The leave to
   * reach its address is asked first, from the click itself, where it is not
   * known to be given, and that for `others` with it: Firefox asks the owner
   * only for a request that a click made, and nothing may be awaited before it.
   */
  function askFor(others: readonly string[]) {
    if (!drafts) return;
    const address = taken(drafts.url);
    if (!address.ok || !address.url) {
      setRefusal(address.ok ? `Give ${name}'s address first.` : address.reason);
      return;
    }
    const given = reach.url === address.url && reach.granted === true;
    const origins = [...(given ? [] : (leaveFor(address.url) ?? [])), ...others];
    const leave = origins.length
      ? browser.permissions.request({ origins }).catch(() => false)
      : Promise.resolve(true);
    setRefusal("");
    setAnswer(null);
    setAsking(true);
    void leave
      .then(() => keep({ url: address.url, apiKey: drafts.apiKey.trim() }))
      .then(ask)
      .then(
        ({ connected, words }) =>
          setAnswer({ tone: connected ? "ok" : "danger", words }),
        () => setAnswer({ tone: "danger", words: NO_ANSWER }),
      )
      .finally(() => setAsking(false));
  }

  return {
    name,
    example,
    /** Its settings as they are kept: null until they are read. */
    kept,
    drafts,
    type: (field: keyof ServerSettings, value: string) => {
      if (drafts) setDrafts({ ...drafts, [field]: value });
    },
    keepField,
    refusal,
    /** Whether Firefox is known not to let the extension reach it, and what asks for it. */
    unreachable: !!kept?.url && reach.granted === false,
    askReach,
    asking,
    answer,
    /** Ask it again, as what is known of it is old. */
    askNow: () => askFor([]),
    /** Test the connection, as the tool is set up. */
    test: () => askFor(alongside),
  };
}

export type Server = ReturnType<typeof useServer>;

/**
 * How the server stands: what the asking from here said, else what stood in
 * the way of the last one by itself.
 */
export function standingOf(
  { answer, asking }: Server,
  asked: Asked | null,
): { tone: Tone; words: string } | null {
  if (asking) return null;
  if (answer) return answer;
  return asked?.failed
    ? { tone: "danger", words: `${asked.failed} Asked ${when(asked.at)}.` }
    : null;
}

/**
 * The rows of a server in its group: the leave, its address, its key and the
 * test of the connection. The key is a password field, and is never written
 * out.
 */
export function ServerFields({
  server,
  standing,
  unreachable,
  addressHelp,
  keyHelp,
  keyPlaceholder,
}: {
  server: Server;
  standing: ReturnType<typeof standingOf>;
  /** What is said where Firefox does not let the extension reach it. */
  unreachable: string;
  addressHelp: string;
  keyHelp: string;
  keyPlaceholder: string;
}) {
  const ids = useId();
  const { refusal, drafts, asking } = server;
  if (!drafts) return null;

  const field = (name: keyof ServerSettings) => ({
    id: `${ids}-${name}`,
    value: drafts[name],
    onChange: (event: { target: { value: string } }) =>
      server.type(name, event.target.value),
    onBlur: () => server.keepField(name),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") server.keepField(name);
    },
  });

  return (
    <>
      {server.unreachable && (
        <div className="space-y-3 px-5 py-4">
          <Problem tone="warn">{unreachable}</Problem>
          <Button size="sm" onClick={server.askReach}>
            Allow it
          </Button>
        </div>
      )}
      <FoundSettingsRow
        labelId={`${ids}-url-label`}
        htmlFor={`${ids}-url`}
        label="Address"
        help={addressHelp}
        controlClassName="space-y-2"
      >
        <Input
          {...field("url")}
          type="text"
          placeholder={server.example}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={refusal ? true : undefined}
          aria-describedby={refusal ? `${ids}-url-reason` : undefined}
          className={MONO}
        />
        <FieldReason id={`${ids}-url-reason`} size="sm">
          {refusal}
        </FieldReason>
      </FoundSettingsRow>
      <FoundSettingsRow
        labelId={`${ids}-apiKey-label`}
        htmlFor={`${ids}-apiKey`}
        label="API key"
        help={keyHelp}
      >
        <Input
          {...field("apiKey")}
          type="password"
          // A new one: what is kept is not the browser's to fill in.
          autoComplete="new-password"
          placeholder={keyPlaceholder}
        />
      </FoundSettingsRow>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
        <div aria-live="polite" className="min-w-0 flex-1">
          {asking ? (
            <Standing tone="busy">Asking {server.name}…</Standing>
          ) : (
            standing && <Standing tone={standing.tone}>{standing.words}</Standing>
          )}
        </div>
        <Button variant="outline" disabled={asking} onClick={server.test}>
          <Plug />
          Test connection
        </Button>
      </div>
    </>
  );
}
