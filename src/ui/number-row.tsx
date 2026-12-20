// A row of a whole number that counts as it is typed, for a tool's section,
// whose settings have no draft and no Save button. Its field is drawn as the
// app's `NumberControl` of `components/settings/setting-row.tsx` draws one:
// an `Input` of numbers, and beside it its unit and its range.
import { useState } from "react";
import { Input } from "@/ui/input";
import { Row } from "@/ui/rows";

/**
 * A whole number of a range. What is typed is handed on at once, for the
 * caller to keep as its rule reads it; a field emptied hands on nothing, and
 * once the field is left it shows the number that is kept.
 */
export function NumberRow({
  label,
  help,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  label: string;
  help?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (next: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Row label={label} help={help}>
      {({ id }) => (
        <div className="flex items-center gap-2.5">
          <Input
            id={id}
            type="number"
            min={min}
            max={max}
            step={step}
            value={typed ?? String(value)}
            onChange={(e) => {
              setTyped(e.target.value);
              if (e.target.value !== "") onChange(Number(e.target.value));
            }}
            onBlur={() => setTyped(null)}
            // On a page this long the wheel is for scrolling: a field that has
            // the focus would count up and down under the pointer instead.
            onWheel={(e) => e.currentTarget.blur()}
            className="w-28 tabular"
          />
          <span className="text-xs-plus text-muted-foreground">
            {[unit, `${min} to ${max}`].filter(Boolean).join(" · ")}
          </span>
        </div>
      )}
    </Row>
  );
}
