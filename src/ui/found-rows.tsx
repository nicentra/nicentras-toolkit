// The rows of a tool's page as the page's search finds them: each the row of
// the same name of the app's copies (`SettingsRow` of `section-card.tsx`,
// `Flag`, `Choice` and `AmountRow` of `rows.tsx`) or of the extension's
// (`NumberRow`), found by its label and what it does, and by `words` where
// what stands beside it says more. The copies stay as the app has them.
import type { ComponentProps } from "react";
import { NumberRow } from "@/ui/number-row";
import { AmountRow, Choice, Flag } from "@/ui/rows";
import { Found } from "@/ui/search";
import { SettingsRow } from "@/ui/section-card";

/** The words a row says beside its label and what it does, for the search. */
type Words = {
  /** What else finds it: the words of what stands beside its label, where they are no text. */
  words?: readonly string[];
};

/** What a row's help says, in words. */
const helpOf = (help: string | readonly string[] | undefined) =>
  typeof help === "string" ? [help] : (help ?? []);

export function FoundSettingsRow({
  words,
  ...row
}: ComponentProps<typeof SettingsRow> & Words) {
  return (
    <Found words={[row.label, ...helpOf(row.help), ...(words ?? [])]}>
      <SettingsRow {...row} />
    </Found>
  );
}

export function FoundFlag({ words, ...row }: ComponentProps<typeof Flag> & Words) {
  return (
    <Found words={[row.label, row.help, ...(words ?? [])]}>
      <Flag {...row} />
    </Found>
  );
}

export function FoundChoice<T extends string>({
  words,
  ...row
}: {
  label: string;
  help?: string;
  items: Record<T, string>;
  chosen: T;
  onChange: (next: T) => void;
} & Words) {
  return (
    <Found words={[row.label, row.help, ...(words ?? [])]}>
      <Choice {...row} />
    </Found>
  );
}

export function FoundAmountRow({
  words,
  ...row
}: ComponentProps<typeof AmountRow> & Words) {
  return (
    <Found words={[row.label, row.help, ...(words ?? [])]}>
      <AmountRow {...row} />
    </Found>
  );
}

export function FoundNumberRow({
  words,
  ...row
}: ComponentProps<typeof NumberRow> & Words) {
  return (
    <Found words={[row.label, row.help, ...(words ?? [])]}>
      <NumberRow {...row} />
    </Found>
  );
}
