import { Download, FileUp, Import } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/ui/button";
import { ChoiceSelect } from "@/ui/choice-select";
import { FieldReason } from "@/ui/field-reason";
import { FilePick } from "@/ui/file-pick";
import { FoundSettingsRow } from "@/ui/found-rows";
import { Label } from "@/ui/label";
import { Standing } from "@/ui/standing";
import { Textarea } from "@/ui/textarea";
import { ToolGroup } from "@/ui/tool-group";
import { type Found, foundWords, type How, readScriptValues } from "./script-values";

const HOW: Record<How, string> = {
  merge: "Merge them into yours",
  replace: "Replace yours with them",
};

/**
 * What the user script kept, pasted or picked as a file and read
 * (`script-values.ts`): Tampermonkey's values, or the file of the script's
 * Export. It is shown as found, and kept only on Import. Below it, the
 * script's file written from what is kept here.
 */
export function ScriptImport({
  onImport,
  onExport,
}: {
  /** Keep what was found; it resolves once it is kept. */
  onImport: (found: Found, how: How) => Promise<void>;
  /** Write the script's file of what is kept. */
  onExport: () => void;
}) {
  const ids = useId();
  const [text, setText] = useState("");
  const [refusal, setRefusal] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(null);

  function read(value: string) {
    const read = readScriptValues(value);
    setRefusal("refusal" in read ? read.refusal : null);
    setFound("found" in read ? read.found : null);
  }

  function pick(file: File) {
    file.text().then(
      (value) => {
        setText(value);
        read(value);
      },
      () => setRefusal(`${file.name} could not be read.`),
    );
  }

  return (
    <ToolGroup
      id="from-the-user-script"
      title="From the user script"
      blurb="What the EH nHanced user script kept, brought over once: its lists, the scores, its options and its Transmission settings. Turn the script off in Tampermonkey then, or the search page gets both."
    >
      <FoundSettingsRow
        labelId={`${ids}-label`}
        htmlFor={`${ids}-values`}
        label="Tampermonkey's values"
        help={[
          "In Tampermonkey's dashboard, open the script, then its Storage tab (Tampermonkey may show it only in its advanced config mode), and copy all of what it shows. The file of the script's own Export is read as well, which holds no password.",
          "Paste it here, or pick a file that holds it.",
        ]}
        controlClassName="space-y-2"
      >
        <Textarea
          id={`${ids}-values`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={5}
          spellCheck={false}
          aria-invalid={refusal !== null || undefined}
          aria-describedby={refusal ? `${ids}-reason` : undefined}
          className="max-h-48 font-mono text-xs"
        />
        <FieldReason id={`${ids}-reason`} size="sm">
          {refusal}
        </FieldReason>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!text.trim()}
            onClick={() => read(text)}
          >
            Read
          </Button>
          <FilePick
            accept=".json,application/json,text/plain"
            label="A file of Tampermonkey's values or of the script's Export"
            onPick={pick}
          >
            {(open) => (
              <Button variant="outline" size="sm" onClick={open}>
                <FileUp />
                Pick a file…
              </Button>
            )}
          </FilePick>
        </div>
      </FoundSettingsRow>
      {found && (
        <ImportFound
          found={found}
          onImport={(how) => {
            onImport(found, how).then(
              () => {
                setFound(null);
                setText("");
              },
              () => undefined,
            );
          }}
          onCancel={() => setFound(null)}
        />
      )}
      <FoundSettingsRow
        labelId={`${ids}-export-label`}
        label="The script's file"
        help="The lists, the scores, the options and the Transmission settings but the password, in the file the user script's Export writes and its Import reads."
      >
        <Button variant="outline" size="sm" onClick={onExport}>
          <Download />
          Export
        </Button>
      </FoundSettingsRow>
    </ToolGroup>
  );
}

/**
 * What an import found, before anything of it is kept: what it is, how its
 * lists and scores are taken where it has some, and Import or Cancel.
 */
function ImportFound({
  found,
  onImport,
  onCancel,
}: {
  found: Found;
  onImport: (how: How) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [how, setHow] = useState<How>("merge");
  const lists = Object.keys(found.lists).length > 0 || found.counts !== null;
  const over = [
    found.options && "options",
    found.transmission && "Transmission settings",
  ].filter(Boolean);
  return (
    <div className="space-y-3 px-5 py-4">
      <Standing tone="quiet">
        Found {foundWords(found)}.
        {over.length > 0 && ` Its ${over.join(" and ")} take the place of those here.`}
      </Standing>
      {lists && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Label id={`${id}-how`} className="text-xs-plus text-muted-foreground">
            Its lists and scores
          </Label>
          <ChoiceSelect
            items={HOW}
            value={how}
            onChange={setHow}
            labelledBy={`${id}-how`}
            size="sm"
            className="w-64"
          />
          <p className="w-full text-xs-plus text-muted-foreground">
            {how === "merge"
              ? "A tag your list has is kept once, and each tag keeps the larger of its two scores."
              : "Each list it has, and its scores, take the place of yours; a list it lacks stays as it is."}
          </p>
        </div>
      )}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => onImport(how)}>
          <Import />
          Import
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
