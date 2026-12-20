import { Import } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/ui/button";
import { ChoiceSelect } from "@/ui/choice-select";
import { Label } from "@/ui/label";
import { Standing } from "@/ui/standing";

/** What becomes of the saved searches of an import: merged into the list, or in its place. */
export type How = "merge" | "replace";

const HOW: Record<How, string> = {
  merge: "Merge them into the list",
  replace: "Replace the list with them",
};

/**
 * What an import found, before anything of it is kept: what it is, how its
 * saved searches are taken where it has some, and Import or Cancel. Nothing
 * is written until Import.
 */
export function ImportFound({
  said,
  searches,
  settings,
  onImport,
  onCancel,
}: {
  /** What was found, in words: "12 saved searches". */
  said: string;
  /** Whether it has saved searches, which are merged into the list or replace it. */
  searches: boolean;
  /** Whether it has settings, which take the place of those here. */
  settings: boolean;
  onImport: (how: How) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [how, setHow] = useState<How>("merge");
  return (
    <div className="space-y-3 px-5 py-4">
      <Standing tone="quiet">
        Found {said}.{settings && " Its settings take the place of those here."}
      </Standing>
      {searches && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Label id={`${id}-how`} className="text-xs-plus text-muted-foreground">
            Its saved searches
          </Label>
          <ChoiceSelect
            items={HOW}
            value={how}
            onChange={setHow}
            labelledBy={`${id}-how`}
            size="sm"
            className="w-64"
          />
          {how === "merge" && (
            <p className="w-full text-xs-plus text-muted-foreground">
              A search whose name the list has takes the imported query.
            </p>
          )}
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
