import { Copy, Download, Plus, Trash2, Upload } from "lucide-react";
import {
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  type Arranging,
  ArrangeHandle,
  ArrangeSaid,
  LandingLine,
  useArranging,
  useHandleHelp,
} from "@/ui/arrange";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { RemoveButton } from "@/ui/controls";
import { FieldReason } from "@/ui/field-reason";
import { FilePick } from "@/ui/file-pick";
import { FoundSettingsRow } from "@/ui/found-rows";
import { Input } from "@/ui/input";
import { DIVIDED_SHOWN, Found, useFound } from "@/ui/search";
import { Tip } from "@/ui/tip";
import { ToolGroup } from "@/ui/tool-group";
import { cn } from "@/ui/utils";
import { type Keyed, keyed, movedTo, newKey } from "./arranged";
import { type How, ImportFound } from "./ImportFound";
import {
  duplicated,
  edited,
  merged,
  readSearchFile,
  refusalOf,
  SEARCH_FILE_NAME,
  searchFile,
  trimmed,
} from "./saved-searches";
import { type SavedSearch, shownName } from "./settings";

/** What the section says as it comes, in its live region. */
export type Say = (tone: "ok" | "warn" | "danger", words: string) => void;

type Row = Keyed<SavedSearch>;

/** What a row just added holds before anything is typed in it. */
const EMPTY: SavedSearch = { name: "", query: "" };

/** What the row of a search that is new, and not kept yet, is called. */
const NEW_SEARCH = "New saved search";

/**
 * The saved searches, in the order of the bar's menu: each renamed and
 * edited where it stands, copied right below itself, deleted after a
 * question, and moved by its handle; and a new one added at the end. Below
 * them, the user script's own file of them, imported and exported. The
 * page's search finds a search by its name and its query.
 */
export function SavedSearches({
  searches,
  onChange,
  say,
}: {
  searches: readonly SavedSearch[];
  onChange: (list: SavedSearch[]) => void;
  say: Say;
}) {
  const ids = useId();
  // Each search keeps its key while it is moved or edited here, so that its
  // row, its drafts and the focus stay with it.
  const [rows, setRows] = useState<Row[]>(() => keyed([], searches));
  const [had, setHad] = useState(searches);
  if (had !== searches) {
    setHad(searches);
    setRows(keyed(rows, searches));
  }
  // The key of the row just added, which is kept once its query is given,
  // and of the copy just made, whose name takes the focus.
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const freshQuery = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [removing, setRemoving] = useState<Row | null>(null);
  const [file, setFile] = useState<{ name: string; searches: SavedSearch[] } | null>(
    null,
  );
  const [fileRefusal, setFileRefusal] = useState<string | null>(null);

  const list = rows.map((row) => row.item);
  const write = (next: Row[]) => {
    setRows(next);
    onChange(next.map((row) => row.item));
  };

  const keys = rows.map((row) => row.key);
  const arranging = useArranging({
    ids: keys,
    label: (key) => {
      const row = rows.find((other) => other.key === key);
      return row ? shownName(row.item) : key;
    },
    axis: "y",
    gap: 0,
    onMove: (key, to) => write(movedTo(rows, keys.indexOf(key), to)),
  });
  const handle = useHandleHelp();

  // A row is added once: while one is there, its query takes the focus again.
  function add() {
    if (fresh) freshQuery.current?.focus();
    else setFresh(newKey());
  }

  // The row just added goes, and nothing of it is kept. Where the owner let
  // it go, the button that adds one takes the focus, once the row is gone:
  // its field, left while it is still there, would keep what it holds.
  function drop(refocus: boolean) {
    if (!refocus) {
      setFresh(null);
      return;
    }
    flushSync(() => setFresh(null));
    addButton.current?.focus();
  }

  function duplicate(row: Row, at: number) {
    const next = keyed(rows, duplicated(list, at));
    const copy = next[at + 1];
    if (!copy) return;
    write(next);
    setCopied(copy.key);
    say("ok", `Duplicated "${shownName(row.item)}" as "${copy.item.name}".`);
  }

  function pick(picked: File) {
    picked.text().then(
      (text) => {
        let data: unknown;
        try {
          data = JSON.parse(text) as unknown;
        } catch {
          data = null;
        }
        const read = readSearchFile(data);
        setFileRefusal(
          read
            ? null
            : `${picked.name} is not the user script's file of saved searches: a list of names and queries.`,
        );
        setFile(read && { name: picked.name, searches: read });
      },
      () => setFileRefusal(`${picked.name} could not be read.`),
    );
  }

  function importFile(how: How) {
    if (!file) return;
    const next = how === "replace" ? file.searches : merged(list, file.searches);
    onChange(next);
    setFile(null);
    const count = file.searches.length;
    say("ok", `Imported ${count} saved ${count === 1 ? "search" : "searches"}.`);
  }

  function exportFile() {
    const url = URL.createObjectURL(
      new Blob([searchFile(list)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = SEARCH_FILE_NAME;
    link.click();
    // Once the download has taken the file.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  // The row just added stands last, in the same list as the others, so that
  // it stays the same row, with the focus where it is, once it is kept.
  const shown = fresh ? [...rows, { key: fresh, item: EMPTY }] : rows;

  return (
    <ToolGroup
      id="saved-searches"
      title="Saved searches"
      blurb="Those of the filter bar's menu, in its order. A name is given once; a search without one is called by its query."
    >
      <Found words={[]}>
        {shown.length ? (
          <ul aria-label="Saved searches" className={DIVIDED_SHOWN}>
            {shown.map((row, at) => (
              <SearchRow
                key={row.key}
                row={row}
                at={at}
                list={list}
                arranging={arranging}
                handleHelp={handle.id}
                is={
                  row.key === fresh
                    ? {
                        fresh: true,
                        queryRef: freshQuery,
                        onKeep: (search) => {
                          write([...rows, { key: row.key, item: trimmed(search) }]);
                          setFresh(null);
                        },
                        onDrop: drop,
                      }
                    : {
                        fresh: false,
                        copy: row.key === copied,
                        onEdit: (search) => {
                          const next = edited(list, at, search);
                          write(
                            rows.map((other, place) => ({
                              ...other,
                              item: next[place] ?? other.item,
                            })),
                          );
                        },
                        onDuplicate: () => duplicate(row, at),
                        onRemove: () => setRemoving(row),
                      }
                }
              />
            ))}
          </ul>
        ) : (
          <p className="px-5 py-4 text-sm text-muted-foreground">
            No search is saved yet. Searches are saved on Danbooru, from the filter
            bar's menu of saved searches ("Save current…"), or added here.
          </p>
        )}
        {handle.help}
        <LandingLine at={arranging.line} />
        <ArrangeSaid said={arranging.said} />
        <div className="px-5 pt-1.5 pb-4">
          <Button ref={addButton} variant="subtle" size="sm" onClick={add}>
            <Plus />
            Add a saved search
          </Button>
        </div>
      </Found>

      <FoundSettingsRow
        labelId={`${ids}-file-label`}
        label="The user script's file"
        help="The saved searches as the user script exported them: a list of names and queries."
        under={
          <FieldReason id={`${ids}-file-reason`} size="sm" className="mt-2">
            {fileRefusal}
          </FieldReason>
        }
      >
        <div className="flex flex-wrap gap-2">
          <FilePick
            accept=".json,application/json"
            label="The user script's file of saved searches"
            onPick={pick}
          >
            {(open) => (
              <Button variant="outline" size="sm" onClick={open}>
                <Upload />
                Import…
              </Button>
            )}
          </FilePick>
          <Button
            variant="outline"
            size="sm"
            disabled={!rows.length}
            onClick={exportFile}
          >
            <Download />
            Export
          </Button>
        </div>
      </FoundSettingsRow>
      {file && (
        <ImportFound
          said={`${file.searches.length} saved ${file.searches.length === 1 ? "search" : "searches"} in ${file.name}`}
          searches
          settings={false}
          onImport={importFile}
          onCancel={() => setFile(null)}
        />
      )}

      {removing && (
        <ConfirmDialog
          title={`Delete "${shownName(removing.item)}"?`}
          action="Delete"
          icon={Trash2}
          variant="destructive"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            write(rows.filter((row) => row.key !== removing.key));
            setRemoving(null);
            say("ok", `Deleted "${shownName(removing.item)}".`);
          }}
        >
          It is taken out of the filter bar's menu of saved searches.
        </ConfirmDialog>
      )}
    </ToolGroup>
  );
}

/** What a row is: a search that is kept, or one just added that is not yet. */
type RowIs =
  | {
      fresh: false;
      /** Whether it is the copy just made, whose name takes the focus. */
      copy: boolean;
      onEdit: (search: SavedSearch) => void;
      onDuplicate: () => void;
      onRemove: () => void;
    }
  | {
      fresh: true;
      /** Its query, which takes the focus as the row is added, and again. */
      queryRef: RefObject<HTMLInputElement | null>;
      onKeep: (search: SavedSearch) => void;
      /** It goes; `refocus` where the owner let it go, by Escape or its button. */
      onDrop: (refocus: boolean) => void;
    };

/**
 * A saved search: its handle, its name and its query, each changed where it
 * stands and kept as it is left (or on Enter) where the rules take it, and
 * its buttons that copy it and delete it. Escape puts back what is kept.
 *
 * A row just added is kept the same way once its query is given, and goes
 * again where it is left without one, or on Escape: nothing of it is kept.
 *
 * While something is typed into the page's search, it has no handle: the
 * order is the whole list's, of which the search shows a part, and it would
 * be moved among searches that are hidden.
 */
function SearchRow({
  row,
  at,
  list,
  arranging,
  handleHelp,
  is,
}: {
  row: Row;
  at: number;
  list: readonly SavedSearch[];
  arranging: Arranging<string>;
  handleHelp: string;
  is: RowIs;
}) {
  const reasonId = useId();
  const { key, item: search } = row;
  const [name, setName] = useState(search.name);
  const [query, setQuery] = useState(search.query);
  const [refusal, setRefusal] = useState<string | null>(null);
  const { searching, shown: found } = useFound({
    said: is.fresh ? [] : [search.name, search.query],
    saying: refusal !== null,
    // The row just added and the copy just made, which the owner types into next.
    added: is.fresh || is.copy,
  });
  // What is kept, changed here or elsewhere, is what the fields show.
  const [was, setWas] = useState(search);
  if (was.name !== search.name || was.query !== search.query) {
    setWas(search);
    setName(search.name);
    setQuery(search.query);
  }

  // `asked` on Enter: a row just added says nothing of its query, while that
  // is still to be typed, as the focus goes from one of its fields to another.
  const commit = (asked: boolean) => {
    const waiting = is.fresh
      ? !asked && !query.trim()
      : name === search.name && query === search.query;
    if (waiting) {
      setRefusal(null);
      return;
    }
    const refused = refusalOf(list, at, { name, query });
    setRefusal(refused);
    if (refused) return;
    if (is.fresh) is.onKeep({ name, query });
    else is.onEdit({ name, query });
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (is.fresh) {
        is.onDrop(true);
        return;
      }
      setName(search.name);
      setQuery(search.query);
      setRefusal(null);
    }
  };
  // A row just added that the focus leaves without a query goes again. Where
  // the focus went to nothing, the owner clicked beside the fields, or turned
  // to another tab or window, which keeps the focus here for their return.
  const left = (event: FocusEvent<HTMLLIElement>) => {
    if (!is.fresh || query.trim()) return;
    const item = event.currentTarget;
    const to = event.relatedTarget;
    if (to instanceof Node && item.contains(to)) return;
    if (to) is.onDrop(false);
    else
      setTimeout(() => {
        if (!item.contains(document.activeElement)) is.onDrop(false);
      });
  };
  const shown = is.fresh ? NEW_SEARCH : shownName(search);
  // Of a refusal, the query is the one at fault where it is empty, and else the name.
  const queryRefused = refusal !== null && !query.trim();
  const field = {
    size: "sm" as const,
    spellCheck: false,
    onBlur: () => commit(false),
    onKeyDown: keys,
    "aria-describedby": refusal ? reasonId : undefined,
  };

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- it hears the focus leave its own fields and buttons, and is no control
    <li
      ref={is.fresh ? undefined : arranging.itemRef(key)}
      style={arranging.itemStyle(key)}
      aria-label={shown}
      hidden={!found}
      onBlur={left}
      className={cn(
        "relative grid grid-cols-[auto_minmax(0,1fr)_minmax(0,2fr)_auto] items-center gap-x-2 gap-y-1.5 px-5 py-2.5",
        arranging.lifted === key && "rounded-xl bg-popover shadow-float-lg",
      )}
    >
      {is.fresh || searching ? (
        // Not kept, it is not moved yet, nor while the search shows a part of
        // the list: room for the handle it has then.
        <span aria-hidden className="size-6" />
      ) : (
        <ArrangeHandle
          label={shown}
          describedBy={handleHelp}
          {...arranging.handleProps(key)}
        />
      )}
      <Input
        {...field}
        aria-label="Name"
        placeholder={search.query || "Name"}
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-invalid={(refusal !== null && !queryRefused) || undefined}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the copy just made, which is renamed next
        autoFocus={!is.fresh && is.copy}
      />
      <Input
        {...field}
        ref={is.fresh ? is.queryRef : undefined}
        aria-label="Query"
        placeholder="Query"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-invalid={queryRefused || undefined}
        className="font-mono"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the row just added, whose query is typed next
        autoFocus={is.fresh}
      />
      <div className="flex gap-1">
        {is.fresh ? (
          <>
            <span aria-hidden className="size-8" />
            <RemoveButton
              quiet
              label="Discard the new saved search"
              tip="Discard"
              onClick={() => is.onDrop(true)}
            />
          </>
        ) : (
          <>
            <Tip label="Duplicate">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Duplicate ${shown}`}
                onClick={is.onDuplicate}
              >
                <Copy />
              </Button>
            </Tip>
            <RemoveButton
              label={`Delete ${shown}`}
              tip="Delete"
              onClick={is.onRemove}
            />
          </>
        )}
      </div>
      <FieldReason id={reasonId} size="sm" className="col-start-2 col-end-4">
        {refusal}
      </FieldReason>
    </li>
  );
}
