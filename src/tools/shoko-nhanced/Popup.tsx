import { Check, ExternalLink, RefreshCw, Settings, Undo2 } from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";
import { Button } from "@/ui/button";
import { showSection } from "@/ui/show-section";
import { Spinner } from "@/ui/spinner";
import { Problem, Standing } from "@/ui/standing";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import { when } from "@/ui/when";
import { ask, type How, type Maybe, type Shown } from "./messages";
import { SECTION, siteOf } from "./sites";
import { SHOKO_NHANCED } from "./tool";
import { candidateWords, type Count, episodesWords, episodeWords } from "./words";

/**
 * How long the popup waits to know whether this block is in it, in ms: what
 * is below it would jump where it came later.
 */
export const PATIENCE = 500;

/**
 * The tool's block of the popup (#129), only where the tab it was opened over
 * is a page about a series: whether Shoko has it, and which episodes of it.
 * It says what is known at once, and has Shoko asked for what is due
 * meanwhile. `onKnown` hears once it is known whether there is a block.
 */
export function ShokoNhancedPopup({ onKnown }: { onKnown: () => void }) {
  const { shown, asking, tell } = useShown(onKnown);
  if (!shown || !isSaid(shown)) return null;
  const { needs, failed, asOf, isPrivate } = shown;
  return (
    <ToolSection tool={SHOKO_NHANCED} compact>
      <ToolPart>
        {needs === "address" ? (
          <NoAddress />
        ) : (
          <>
            {needs === "leave" ? (
              <Problem tone="warn">
                Firefox does not let the extension reach Shoko at its address. Allow it
                on the options page.
              </Problem>
            ) : (
              failed &&
              asking !== "now" && (
                <Problem tone="warn">
                  {failed}
                  {asOf !== null && " What is here was known before."}
                </Problem>
              )
            )}
            <Told shown={shown} asking={asking !== null} tell={tell} />
            <div className="flex min-h-7 items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {isPrivate
                  ? "Shoko is not asked for a private window."
                  : asOf !== null && `As of ${when(asOf)}.`}
              </p>
              {needs === "leave" ? (
                <OptionsButton />
              ) : (
                !isPrivate && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={asking !== null}
                    onClick={() =>
                      tell((tab) => ask("tab", { tab, how: "now" }), "now")
                    }
                  >
                    {asking ? <Spinner aria-hidden="true" /> : <RefreshCw />}
                    Look again
                  </Button>
                )
              )}
            </div>
          </>
        )}
      </ToolPart>
    </ToolSection>
  );
}

/**
 * Whether the block says anything: not of a page that says itself that it is
 * of a regular anime, which the owner's Shoko is not about, unless it is there.
 */
const isSaid = ({ told }: Shown): boolean =>
  told.is === "there" ||
  told.is === "maybe" ||
  !told.regular ||
  (told.is === "not" && told.said);

/** What of a tab is asked, and how what comes of it is taken. */
type Tell = (what: (tab: number) => Promise<Shown | null>, how: How) => void;

/** What is shown of the popup's tab, and what is being asked for it. */
function useShown(onKnown: () => void): {
  shown: Shown | null;
  asking: How | null;
  tell: Tell;
} {
  const [shown, setShown] = useState<Shown | null>(null);
  const [asking, setAsking] = useState<How | null>(null);
  const tab = useRef<number | null>(null);
  const known = useRef(onKnown);

  useEffect(() => {
    let gone = false;
    const say = known.current;
    const patience = setTimeout(say, PATIENCE);
    const look = async () => {
      const [open] = await browser.tabs.query({ active: true, currentWindow: true });
      // Any other tab's popup is what it was, and waits for nothing.
      if (open?.id === undefined || !siteOf(open.url)) return;
      const { id } = open;
      tab.current = id;
      const kept = await ask("tab", { tab: id, how: "kept" });
      if (gone || !kept) return;
      setShown(kept);
      // Whether there is a block at all may be known only once AniList was asked.
      if (kept.told.is !== "unknown") say();
      setAsking("due");
      const due = await ask("tab", { tab: id, how: "due" });
      if (gone) return;
      setShown(due);
      setAsking(null);
    };
    look()
      .catch(() => {
        if (!gone) setAsking(null);
      })
      .finally(say);
    return () => {
      gone = true;
      clearTimeout(patience);
    };
  }, []);

  const tell: Tell = (what, how) => {
    const id = tab.current;
    if (id === null) return;
    setAsking(how);
    what(id)
      .then(async (answered) => {
        setShown(answered);
        if (how !== "kept") return;
        // Another series may be told now, whose episodes were not asked.
        setAsking("due");
        setShown(await ask("tab", { tab: id, how: "due" }));
      })
      .catch(() => undefined)
      .finally(() => setAsking(null));
  };
  return { shown, asking, tell };
}

function OptionsButton() {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        void showSection(SECTION).then(() => window.close());
      }}
    >
      <Settings />
      Options
    </Button>
  );
}

/** What is there before the owner has given Shoko's address: one line. */
function NoAddress() {
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-xs-plus text-muted-foreground">
        Give Shoko's address to look this up.
      </p>
      <OptionsButton />
    </div>
  );
}

/** What is known of the page: there, maybe, not there, or what it can't be told by. */
function Told({
  shown: { told, asOf, site, isPrivate },
  asking,
  tell,
}: {
  shown: Shown;
  asking: boolean;
  tell: Tell;
}) {
  if (told.is === "there")
    return (
      <There told={told} asking={asking}>
        {told.said && <TakeBack tell={tell}>You said that this is it.</TakeBack>}
      </There>
    );
  if (told.is === "maybe")
    return (
      <MaybeThis
        candidates={told.candidates}
        asking={asking}
        isPrivate={isPrivate}
        answer={(is) => tell((tab) => ask("answer", { tab, is }), "kept")}
      />
    );
  if (asking && (asOf === null || told.is === "unknown"))
    return (
      <Standing as="output" tone="busy">
        Looking it up…
      </Standing>
    );
  if (told.is === "unknown")
    return (
      <Standing as="output" tone="quiet">
        {told.why === "unlisted"
          ? "AniList does not name this series' page on MyAnimeList, by which Shoko would know it."
          : site === "AniList"
            ? "It is not known yet which series this is: AniList did not say."
            : "It is not known yet which series this is: Shoko did not say."}
      </Standing>
    );
  // Where nothing of Shoko is known, its problem above says why.
  if (asOf === null) return null;
  return (
    <>
      <Standing as="output" tone="quiet">
        Not in your Shoko.
      </Standing>
      {told.said && <TakeBack tell={tell}>You said that it is none of yours.</TakeBack>}
    </>
  );
}

/** A series that is there: its name, which leads to it in Shoko, and its episodes. */
function There({
  told: { name, address, count },
  asking,
  children,
}: {
  told: Extract<Shown["told"], { is: "there" }>;
  asking: boolean;
  children: ReactNode;
}) {
  const open = (event: MouseEvent) => {
    // A click with a key says itself where it opens it.
    if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    void browser.tabs.create({ url: address }).then(() => window.close());
  };
  return (
    <div className="space-y-2">
      <a
        href={address}
        target="_blank"
        rel="noreferrer"
        title="Open it in Shoko"
        onClick={open}
        className="group/name flex w-fit max-w-full items-start gap-1.5 rounded-sm text-sm font-medium text-foreground hover:text-brand focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="line-clamp-2 min-w-0 wrap-anywhere">{name}</span>
        <ExternalLink
          aria-hidden="true"
          className="mt-1 size-3.5 shrink-0 text-muted-foreground group-hover/name:text-brand"
        />
      </a>
      <Episodes count={count} asking={asking} />
      {children}
    </div>
  );
}

/** Each line is there from the start, as high as it stays: only its words come later. */
function Episodes({ count, asking }: { count: Count; asking: boolean }) {
  const { here, out, episode } = count;
  const all = here === out;
  const looking = episode?.here === null && asking;
  return (
    <div className="space-y-1.5" aria-live="polite">
      {episode &&
        (looking ? (
          <Standing tone="busy">Looking for episode {episode.number}…</Standing>
        ) : (
          <Standing tone={episodeWords(episode).tone}>
            {episodeWords(episode).words}
          </Standing>
        ))}
      <Standing tone={all ? "ok" : episode?.here ? "quiet" : "warn"}>
        {episodesWords(count)}
      </Standing>
    </div>
  );
}

/** "Maybe this one?": the series it may be, each with its answer. */
function MaybeThis({
  candidates,
  asking,
  isPrivate,
  answer,
}: {
  candidates: Maybe[];
  asking: boolean;
  isPrivate: boolean;
  answer: (is: number | null) => void;
}) {
  return (
    <div className="space-y-2.5">
      <h3 className="text-sm font-medium text-foreground">Maybe this one?</h3>
      <ul aria-label="Series it may be" className="divide-y divide-line-soft">
        {candidates.map(({ anidb, name, year, episodes }) => (
          <li key={anidb} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-xs-plus wrap-anywhere text-foreground">
                {name}
              </p>
              <p className="text-xs text-muted-foreground">
                {candidateWords({ year, episodes })}
              </p>
            </div>
            {!isPrivate && (
              <Button
                variant="outline"
                size="sm"
                disabled={asking}
                aria-label={`Yes, this one: ${name}`}
                onClick={() => answer(anidb)}
              >
                <Check />
                Yes, this one
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!isPrivate && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full"
          disabled={asking}
          onClick={() => answer(null)}
        >
          None of these
        </Button>
      )}
    </div>
  );
}

/** What the owner answered before, and the way back from it. */
function TakeBack({ tell, children }: { tell: Tell; children: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground">{children}</p>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => tell((tab) => ask("takeBack", { tab }), "kept")}
      >
        <Undo2 />
        Take it back
      </Button>
    </div>
  );
}
