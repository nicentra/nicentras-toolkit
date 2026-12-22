import { Eraser, RotateCcw } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { RemoveButton } from "@/ui/controls";
import { FieldReason } from "@/ui/field-reason";
import { FoundSettingsRow } from "@/ui/found-rows";
import { Input } from "@/ui/input";
import { ScrollArea } from "@/ui/scroll-area";
import { useFound } from "@/ui/search";
import { ToolGroup } from "@/ui/tool-group";
import {
  byNsThenValue,
  type Entry,
  entriesOf,
  isScored,
  LIST_NAMES,
  LISTS,
  type ListName,
  listNamespaces,
  normalizeEntry,
  refusalOf,
  resetIn,
  type Scores,
  scoreOf,
  typedEntries,
  withAdded,
  without,
} from "./lists";
import type { Settings } from "./settings";

/** What the section says as it comes, in its live region. */
export type Say = (tone: "ok" | "warn" | "danger", words: string) => void;

/** What is asked before it is done: every score reset, a list's scores reset, or a list emptied. */
type Asking =
  | { what: "every score" }
  | { what: "scores"; list: ListName }
  | { what: "list"; list: ListName };

/** What a list is called in words: "content". */
const named = (list: ListName) => LISTS[list].title.toLowerCase();

/** What a list's field takes, by the script's placeholders. */
const PLACEHOLDER: Record<ListName, string> = {
  artists: "Add: value, value, ...",
  content: "Add: f:value, tag:value, ...",
  formats: "Add: value, value, ...",
  languages: "Add: value, value, ...",
};

/** What each list is for, beside its entries. */
const BLURB: Record<ListName, string> = {
  artists:
    "The builder's choice of an artist, and the first of what its field suggests.",
  content:
    "The builder's content tags, in its columns: each with its namespace (f:, m:, x:, tag:, and those of parodies and characters).",
  formats: "The builder's formats (o:), such as artbook or full color.",
  languages: "The builder's languages (l:), such as korean or rewrite.",
};

/**
 * The four lists of the query builder, as the script's settings show them:
 * every score reset at once; then each list, its entries added and taken
 * out, its scores reset and the list emptied, each of those after a
 * question. The script's filter over all of them is the page's search, which
 * finds an entry by its tag.
 */
export function TagLists({
  kept,
  keep,
  say,
}: {
  kept: Settings;
  keep: (values: Partial<Settings>) => void;
  say: Say;
}) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const scored = Object.keys(kept.counts).length;

  function confirm() {
    if (!asking) return;
    if (asking.what === "every score") {
      keep({ counts: {} });
      say("ok", "Reset the search counts of all tags.");
    } else if (asking.what === "scores") {
      keep({ counts: resetIn(kept.counts, listNamespaces(asking.list)) });
      say("ok", `Reset the search counts of all ${named(asking.list)} tags.`);
    } else {
      keep({ [asking.list]: [] });
      say("ok", `Emptied the ${named(asking.list)} list.`);
    }
    setAsking(null);
  }

  return (
    <>
      <ToolGroup
        id="lists"
        title="Lists"
        blurb="What the query builder offers beside the tags of the search. Each search counts its content tags, formats and languages, and the builder shows those searched most first."
      >
        <div className="px-5 py-4">
          <Button
            variant="outline"
            size="sm"
            disabled={!scored}
            onClick={() => setAsking({ what: "every score" })}
          >
            <RotateCcw />
            Reset all scores
          </Button>
        </div>
      </ToolGroup>
      {LIST_NAMES.map((list) => (
        <List
          key={list}
          list={list}
          kept={kept[list]}
          scores={kept.counts}
          onChange={(next) => keep({ [list]: next })}
          onAsk={setAsking}
          say={say}
        />
      ))}
      {asking && (
        <ConfirmDialog
          title={
            asking.what === "every score"
              ? "Reset the search counts of all tags?"
              : asking.what === "scores"
                ? `Reset the search counts of all ${named(asking.list)} tags?`
                : `Remove all ${kept[asking.list].length} entries from the ${named(asking.list)} list?`
          }
          action={asking.what === "list" ? "Empty the list" : "Reset"}
          icon={asking.what === "list" ? Eraser : RotateCcw}
          variant="destructive"
          onCancel={() => setAsking(null)}
          onConfirm={confirm}
        >
          {asking.what === "list"
            ? "The builder no longer offers them, but the tags of a search; their scores stay."
            : "The builder sorts those tags by name until they are searched again."}
        </ConfirmDialog>
      )}
    </>
  );
}

/**
 * A list: what it is called and how many it holds, its field that adds
 * entries by the script's rules, its own reset and emptying, and below them
 * its entries, by namespace and value, each with its score and a button that
 * takes it out. The page's search finds the row by its entries too, and
 * shows those it finds.
 */
function List({
  list,
  kept,
  scores,
  onChange,
  onAsk,
  say,
}: {
  list: ListName;
  kept: readonly string[];
  scores: Scores;
  onChange: (next: string[]) => void;
  onAsk: (asking: Asking) => void;
  say: Say;
}) {
  const ids = useId();
  const [typed, setTyped] = useState("");
  const [refusal, setRefusal] = useState<string | null>(null);
  // What was added last, which the page's search shows whatever is typed.
  const [added, setAdded] = useState<readonly string[]>([]);
  const { title, ns } = LISTS[list];
  const entries = entriesOf(list, kept);
  const shown = entries.toSorted(byNsThenValue);
  const withScores =
    isScored(list) &&
    Object.keys(resetIn(scores, listNamespaces(list))).length <
      Object.keys(scores).length;

  function add() {
    const items = typedEntries(list, typed);
    if (items === null) {
      setRefusal(refusalOf(list));
      return;
    }
    setRefusal(null);
    if (!items.length) return;
    const { list: next, added: count } = withAdded(list, kept, items);
    setTyped("");
    setAdded(items.flatMap((item) => normalizeEntry(list, item)?.key ?? []));
    if (count) onChange(next);
    else
      say(
        "warn",
        `The ${named(list)} list has ${items.length === 1 ? "it" : "them"} already.`,
      );
  }
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      add();
    }
  };

  return (
    <ToolGroup
      id={list}
      title={`${title} (${entries.length})`}
      label={title}
      blurb={BLURB[list]}
    >
      <FoundSettingsRow
        labelId={`${ids}-label`}
        htmlFor={`${ids}-add`}
        label={`Add to ${named(list)}`}
        help={
          ns
            ? `Several at once, separated by commas, each bare or with ${ns}:.`
            : "Several at once, separated by commas, each with its namespace."
        }
        controlClassName="space-y-2"
        after={
          shown.length ? (
            <ScrollArea
              className="max-h-72 border-t border-line-soft"
              contentClassName="px-5 py-3"
            >
              <ul
                aria-label={title}
                className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-x-4 gap-y-0.5"
              >
                {shown.map((entry) => (
                  <EntryRow
                    key={entry.key}
                    entry={entry}
                    added={added.includes(entry.key)}
                    bare={ns !== null}
                    score={isScored(list) ? scoreOf(scores, entry.key) : 0}
                    onRemove={() => {
                      onChange(without(list, kept, entry.key));
                      say(
                        "ok",
                        `Removed ${entry.ns}:${entry.value} from the ${named(list)} list.`,
                      );
                    }}
                  />
                ))}
              </ul>
            </ScrollArea>
          ) : (
            <p className="border-t border-line-soft px-5 py-4 text-sm text-muted-foreground">
              Empty.
            </p>
          )
        }
      >
        <div className="flex gap-2">
          <Input
            id={`${ids}-add`}
            size="sm"
            value={typed}
            placeholder={PLACEHOLDER[list]}
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={keys}
            aria-invalid={refusal !== null || undefined}
            aria-describedby={refusal ? `${ids}-reason` : undefined}
          />
          <Button variant="outline" size="sm" onClick={add}>
            Add
          </Button>
        </div>
        <FieldReason id={`${ids}-reason`} size="sm">
          {refusal}
        </FieldReason>
        <div className="flex flex-wrap gap-2">
          {isScored(list) && (
            <Button
              variant="ghost"
              size="sm"
              disabled={!withScores}
              onClick={() => onAsk({ what: "scores", list })}
            >
              <RotateCcw />
              Reset scores
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={!entries.length}
            onClick={() => onAsk({ what: "list", list })}
          >
            <Eraser />
            Clear list
          </Button>
        </div>
      </FoundSettingsRow>
    </ToolGroup>
  );
}

/**
 * An entry: its value (with its namespace in the content list), its score
 * where it has one, and its button that takes it out. The page's search
 * finds it by its tag, its namespace and its value (`f:glasses`).
 */
function EntryRow({
  entry,
  added,
  bare,
  score,
  onRemove,
}: {
  entry: Entry;
  /** Whether it was just added, which shows it while the page's search holds something. */
  added: boolean;
  bare: boolean;
  score: number;
  onRemove: () => void;
}) {
  const tag = `${entry.ns}:${entry.value}`;
  const { shown } = useFound({ said: [tag], added });
  return (
    <li hidden={!shown} className="flex min-w-0 items-center gap-2 py-0.5">
      <RemoveButton
        label={`Remove ${tag}`}
        tip="Remove from list"
        onClick={onRemove}
        quiet
      />
      <span title={tag} className="min-w-0 truncate text-sm">
        {bare ? entry.value : tag}
      </span>
      {score > 0 && (
        <span
          title={`Searched ${score} ${score === 1 ? "time" : "times"}`}
          className="ml-auto shrink-0 font-mono text-xs text-muted-foreground tabular-nums"
        >
          <span aria-hidden="true">{score}</span>
          <span className="sr-only">
            , searched {score} {score === 1 ? "time" : "times"}
          </span>
        </span>
      )}
    </li>
  );
}
