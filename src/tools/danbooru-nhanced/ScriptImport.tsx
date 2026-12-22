import { FileUp } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/ui/button";
import { FieldReason } from "@/ui/field-reason";
import { FilePick } from "@/ui/file-pick";
import { FoundSettingsRow } from "@/ui/found-rows";
import { Textarea } from "@/ui/textarea";
import { ToolGroup } from "@/ui/tool-group";
import { type How, ImportFound } from "./ImportFound";
import { type Found, foundWords, readScriptValues } from "./script-values";

/**
 * What the user script kept in Tampermonkey, pasted or picked as a file and
 * read (`script-values.ts`), then shown as found, and kept only on Import.
 */
export function ScriptImport({
  onImport,
}: {
  /** Keep what was found; it resolves once it is kept. */
  onImport: (found: Found, how: How) => Promise<void>;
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
      blurb="What the Danbooru nHanced user script kept in Tampermonkey, brought over once: its saved searches and its settings. Turn the script off in Tampermonkey then, or the page gets both."
    >
      <FoundSettingsRow
        labelId={`${ids}-label`}
        htmlFor={`${ids}-values`}
        label="Tampermonkey's values"
        help={[
          "In Tampermonkey's dashboard, open the script, then its Storage tab (Tampermonkey may show it only in its advanced config mode), and copy all of what it shows.",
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
            label="A file of Tampermonkey's values"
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
          said={foundWords(found)}
          searches={found.searches !== null}
          settings={Object.keys(found.settings).length > 0}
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
    </ToolGroup>
  );
}
