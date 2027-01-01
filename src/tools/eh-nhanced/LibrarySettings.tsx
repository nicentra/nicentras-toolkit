import { Plug, RefreshCw } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useState } from "react";
import { browser } from "wxt/browser";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { FieldReason } from "@/ui/field-reason";
import { FoundSettingsRow } from "@/ui/found-rows";
import { Input } from "@/ui/input";
import { Problem, Standing, type Tone } from "@/ui/standing";
import { ToolGroup } from "@/ui/tool-group";
import { tw } from "@/ui/utils";
import { leaveFor, takeAddress } from "./address";
import { ASKED, type Asked, keepLanraragi, LIBRARY, type Library } from "./library";
import { ask } from "./messages";
import { getLanraragi, type Lanraragi, watchLanraragi } from "./settings";
import type { Say } from "./TagLists";
import { useDrafts } from "./use-drafts";
import { useReach } from "./use-reach";

/** The face of what is typed as an address: the app's `MONO`. */
const MONO = tw`font-mono text-xs-plus`;

const KEPT = { get: getLanraragi, watch: watchLanraragi };

/** An address as LANraragi has one where it was installed as its documentation says. */
const EXAMPLE = "http://localhost:3000";

/** What is said of an address that is not taken. */
const WORDS = {
  example: EXAMPLE,
  credentials: "Leave the user name and the password out of the address.",
};

/** What the extension's background script did not do, where it did not answer. */
const NO_ANSWER = "The extension's background script did not answer.";

const when = (at: number) =>
  new Date(at).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });

/** The library as it is known now, and how the last asking went, as they change. */
function useLibrary(): { library: Library | null; asked: Asked | null } {
  const [library, setLibrary] = useState<Library | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  useEffect(() => {
    let gone = false;
    /** Show what is kept, unless a change of it was heard of meanwhile. */
    const follow = <T,>(
      {
        get,
        watch,
      }: { get: () => Promise<T>; watch: (heard: (value: T) => void) => () => void },
      show: (value: T) => void,
    ) => {
      let heard = false;
      const stop = watch((value) => {
        heard = true;
        show(value);
      });
      get().then(
        (value) => {
          if (!gone && !heard) show(value);
        },
        () => undefined,
      );
      return stop;
    };
    const stops = [follow(LIBRARY, setLibrary), follow(ASKED, setAsked)];
    return () => {
      gone = true;
      for (const stop of stops) stop();
    };
  }, []);
  return { library, asked };
}

/**
 * The owner's LANraragi (#105): where it is and its API key, each kept on
 * leaving its field; the leave to reach its address where Firefox has not
 * given it; the test of the connection, which asks it for its archives; and
 * how many of them are known, and since when. The key is a password field,
 * and is never written out.
 */
export function LibrarySettings({ say }: { say: Say }) {
  const ids = useId();
  const { kept, drafts, setDrafts } = useDrafts<Lanraragi>(KEPT);
  const { library, asked } = useLibrary();
  const [refusal, setRefusal] = useState("");
  const [reach, askReach] = useReach(kept?.url || undefined);
  const [answer, setAnswer] = useState<{ tone: Tone; words: string } | null>(null);
  const [asking, setAsking] = useState(false);

  if (!kept || !drafts)
    return (
      <ToolGroup id="lanraragi" title="LANraragi">
        <div className="px-5 py-4">
          <Standing tone="busy">Reading LANraragi's settings…</Standing>
        </div>
      </ToolGroup>
    );

  /** Keep what the fields hold, and forget what an answer said of what they held before. */
  function keep(field: keyof Lanraragi) {
    if (!kept || !drafts) return;
    let value = drafts[field].trim();
    if (field === "url") {
      const taken = takeAddress(drafts.url, "", WORDS);
      setRefusal(taken.ok ? "" : taken.reason);
      if (!taken.ok) return;
      value = taken.url;
    }
    setDrafts({ ...drafts, [field]: value });
    if (value === kept[field]) return;
    setAnswer(null);
    keepLanraragi({ [field]: value }).catch(() =>
      say("danger", "The change could not be kept."),
    );
  }

  /**
   * Have LANraragi asked for its archives, with the fields as they stand. The
   * leave to reach its address is asked first, from the click itself, as
   * Transmission's is.
   */
  function askNow() {
    if (!drafts) return;
    const taken = takeAddress(drafts.url, "", WORDS);
    if (!taken.ok || !taken.url) {
      setRefusal(taken.ok ? "Give LANraragi's address first." : taken.reason);
      return;
    }
    const origins = leaveFor(taken.url);
    const given = reach.url === taken.url && reach.granted === true;
    const leave =
      origins && !given
        ? browser.permissions.request({ origins }).catch(() => false)
        : Promise.resolve(true);
    setRefusal("");
    setAnswer(null);
    setAsking(true);
    void leave
      .then(() => keepLanraragi({ url: taken.url, apiKey: drafts.apiKey.trim() }))
      .then(() => ask("askLibrary"))
      .then(
        ({ connected, words }) =>
          setAnswer({ tone: connected ? "ok" : "danger", words }),
        () => setAnswer({ tone: "danger", words: NO_ANSWER }),
      )
      .finally(() => setAsking(false));
  }

  // What a page of the site had asked, where nobody asked here since.
  const standing =
    answer ??
    (asked?.failed
      ? { tone: "danger" as const, words: `${asked.failed} Asked ${when(asked.at)}.` }
      : null);

  const field = (name: keyof Lanraragi) => ({
    id: `${ids}-${name}`,
    value: drafts[name],
    onChange: (event: { target: { value: string } }) =>
      setDrafts({ ...drafts, [name]: event.target.value }),
    onBlur: () => keep(name),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") keep(name);
    },
  });

  return (
    <ToolGroup
      id="lanraragi"
      title="LANraragi"
      blurb="Marks the galleries you have in your LANraragi, and those you have an earlier version of. To tell versions apart, the numbers and tokens of your library's galleries, and of those a page lists, are sent to E-Hentai's API, without your account."
      saying={!asking && standing?.tone === "danger"}
    >
      {kept.url && reach.granted === false && (
        <div className="space-y-3 px-5 py-4">
          <Problem tone="warn">
            Firefox does not let the extension reach LANraragi at this address yet, so
            it is not asked for your library.
          </Problem>
          <Button size="sm" onClick={askReach}>
            Allow it
          </Button>
        </div>
      )}
      <FoundSettingsRow
        labelId={`${ids}-url-label`}
        htmlFor={`${ids}-url`}
        label="Address"
        help="An http:// or https:// address. Emptying it forgets your library here."
        controlClassName="space-y-2"
      >
        <Input
          {...field("url")}
          type="text"
          placeholder={EXAMPLE}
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
        help="Kept unencrypted in the extension's storage, and left out of exports."
      >
        <Input
          {...field("apiKey")}
          type="password"
          // A new one: what is kept is not the browser's to fill in.
          autoComplete="new-password"
          placeholder="Only if LANraragi asks for one"
        />
      </FoundSettingsRow>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
        <div aria-live="polite" className="min-w-0 flex-1">
          {asking ? (
            <Standing tone="busy">Asking LANraragi…</Standing>
          ) : (
            standing && <Standing tone={standing.tone}>{standing.words}</Standing>
          )}
        </div>
        <Button variant="outline" disabled={asking} onClick={askNow}>
          <Plug />
          Test connection
        </Button>
      </div>
      <FoundSettingsRow
        labelId={`${ids}-library-label`}
        label="Your library"
        beside={
          library && (
            <Badge variant="muted">{`${library.told.toLocaleString("en")} of ${library.total.toLocaleString("en")} ${library.total === 1 ? "archive" : "archives"}`}</Badge>
          )
        }
        help={
          library
            ? `As of ${when(library.at)}. An archive counts where a source: tag or its file's name tells its gallery. It is asked again by itself as you open a page of the site.`
            : "Not known yet. An archive's gallery is told by a source: tag or by its file's name."
        }
      >
        <Button
          variant="outline"
          size="sm"
          disabled={asking || !kept.url}
          onClick={askNow}
        >
          <RefreshCw />
          Ask again now
        </Button>
      </FoundSettingsRow>
    </ToolGroup>
  );
}
