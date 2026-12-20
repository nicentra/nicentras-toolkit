import { Download, Trash2, Upload } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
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
import { Input } from "@/ui/input";
import { SettingsGroup, SettingsRow } from "@/ui/section-card";
import { cn } from "@/ui/utils";
import { type Keyed, keyed, movedAmong } from "./arranged";
import { type How, ImportFound } from "./ImportFound";
import {
  edited,
  merged,
  readSearchFile,
  refusalOf,
  SEARCH_FILE_NAME,
  searchFile,
} from "./saved-searches";
import { type SavedSearch, shownName } from "./settings";

/** What the section says as it comes, in its live region. */
export type Say = (tone: "ok" | "warn" | "danger", words: string) => void;

type Row = Keyed<SavedSearch>;

/**
 * The saved searches, in the order of the bar's menu: each renamed and
 * edited where it stands, deleted after a question, and moved by its handle.
 * Below them, the user script's own file of them, imported and exported.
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
    onMove: (key, to) => write(movedAmong(rows, () => true, keys.indexOf(key), to)),
  });
  const handle = useHandleHelp();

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

  return (
    <SettingsGroup
      title="Saved searches"
      blurb="Those of the filter bar's menu, in its order. A name is given once; a search without one is called by its query."
    >
      <div>
        {rows.length ? (
          <ul aria-label="Saved searches" className="divide-y divide-line-soft">
            {rows.map((row, at) => (
              <SearchRow
                key={row.key}
                row={row}
                at={at}
                list={list}
                arranging={arranging}
                handleHelp={handle.id}
                onEdit={(search) => {
                  const next = edited(list, at, search);
                  write(
                    rows.map((other, place) => ({
                      ...other,
                      item: next[place] ?? other.item,
                    })),
                  );
                }}
                onRemove={() => setRemoving(row)}
              />
            ))}
          </ul>
        ) : (
          <p className="px-5 py-4 text-sm text-muted-foreground">
            No search is saved yet. Searches are saved on Danbooru, from the filter
            bar's menu of saved searches ("Save current…").
          </p>
        )}
        {handle.help}
        <LandingLine at={arranging.line} />
        <ArrangeSaid said={arranging.said} />
      </div>

      <SettingsRow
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
      </SettingsRow>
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
    </SettingsGroup>
  );
}

/**
 * A saved search: its handle, its name and its query, each changed where it
 * stands and kept as it is left (or on Enter) where the rules take it, and
 * its button that deletes it. Escape puts back what is kept.
 */
function SearchRow({
  row,
  at,
  list,
  arranging,
  handleHelp,
  onEdit,
  onRemove,
}: {
  row: Row;
  at: number;
  list: readonly SavedSearch[];
  arranging: Arranging<string>;
  handleHelp: string;
  onEdit: (search: SavedSearch) => void;
  onRemove: () => void;
}) {
  const reasonId = useId();
  const { key, item: search } = row;
  const [name, setName] = useState(search.name);
  const [query, setQuery] = useState(search.query);
  const [refusal, setRefusal] = useState<string | null>(null);
  // What is kept, changed here or elsewhere, is what the fields show.
  const [was, setWas] = useState(search);
  if (was.name !== search.name || was.query !== search.query) {
    setWas(search);
    setName(search.name);
    setQuery(search.query);
  }

  const commit = () => {
    if (name === search.name && query === search.query) {
      setRefusal(null);
      return;
    }
    const refused = refusalOf(list, at, { name, query });
    setRefusal(refused);
    if (!refused) onEdit({ name, query });
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setName(search.name);
      setQuery(search.query);
      setRefusal(null);
    }
  };
  const shown = shownName(search);
  // Of a refusal, the query is the one at fault where it is empty, and else the name.
  const queryRefused = refusal !== null && !query.trim();
  const field = {
    size: "sm" as const,
    spellCheck: false,
    onBlur: commit,
    onKeyDown: keys,
    "aria-describedby": refusal ? reasonId : undefined,
  };

  return (
    <li
      ref={arranging.itemRef(key)}
      style={arranging.itemStyle(key)}
      aria-label={shown}
      className={cn(
        "relative grid grid-cols-[auto_minmax(0,1fr)_minmax(0,2fr)_auto] items-center gap-x-2 gap-y-1.5 px-5 py-2.5",
        arranging.lifted === key && "rounded-xl bg-popover shadow-float-lg",
      )}
    >
      <ArrangeHandle
        label={shown}
        describedBy={handleHelp}
        {...arranging.handleProps(key)}
      />
      <Input
        {...field}
        aria-label="Name"
        placeholder={search.query}
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-invalid={(refusal !== null && !queryRefused) || undefined}
      />
      <Input
        {...field}
        aria-label="Query"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-invalid={queryRefused || undefined}
        className="font-mono"
      />
      <RemoveButton label={`Delete ${shown}`} tip="Delete" onClick={onRemove} />
      <FieldReason id={reasonId} size="sm" className="col-start-2 col-end-4">
        {refusal}
      </FieldReason>
    </li>
  );
}
