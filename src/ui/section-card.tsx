import type { ReactNode } from "react";
import { Label } from "@/ui/label";
import { cn, tw } from "@/ui/utils";

/**
 * The card a section of the Settings page is drawn on, its groups and rows
 * one under the other: the settings the server lists, "Signing in" and
 * "Interface".
 */
export const SECTION_CARD = tw`divide-y divide-line-soft overflow-hidden rounded-2xl surface`;

/**
 * The heading of a group of settings in a section, with what the group is
 * for where it says so.
 */
function GroupHeading({ title, blurb }: { title: ReactNode; blurb?: ReactNode }) {
  return (
    <div className="px-5 pt-4">
      <h3 className="text-2xs font-medium tracking-wider text-brand/90 uppercase">
        {title}
      </h3>
      {blurb && (
        <p className="mt-1 max-w-prose text-xs-plus leading-relaxed text-muted-foreground">
          {blurb}
        </p>
      )}
    </div>
  );
}

/**
 * A group of rows in a section (#1035): its heading, where it has one, and
 * its rows one under the other. The groups of the settings the server lists
 * and those of "Interface" alike.
 */
export function SettingsGroup({
  title,
  blurb,
  children,
}: {
  title?: ReactNode;
  /** What the group is for, under its heading. */
  blurb?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      {title ? <GroupHeading title={title} blurb={blurb} /> : null}
      <div className="divide-y divide-line-soft">{children}</div>
    </div>
  );
}

/** What a row is laid out as: what it is, and its control beside it in a wide window or below it in a narrow one. */
const ROW = tw`grid gap-x-10 gap-y-3 px-5 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]`;

/**
 * A row of a section (#1035): its label, what stands beside it, what it
 * does and what stands under that, and its control; and what stands below
 * the row, in the same group, such as a table's rows. The row is a group
 * named by its label. A setting's row is drawn in it (`SettingFrame` of
 * `setting-row.tsx`, with the setting's status beside the label and its
 * key under the help), and so is a row of "Interface", which has neither.
 */
export function SettingsRow({
  labelId,
  htmlFor,
  label,
  beside,
  help,
  under,
  controlClassName,
  after,
  children,
}: {
  /** The id of the label, which names the row. */
  labelId: string;
  /** The control the label is for; none where the row has several, as a table. */
  htmlFor?: string;
  label: string;
  /** What stands beside the label, in one line with it that wraps. */
  beside?: ReactNode;
  /** What it does: a paragraph, or several. */
  help?: string | readonly string[];
  /** What stands under what it does. */
  under?: ReactNode;
  /** The control's column, as `space-y-2` where it holds several parts. */
  controlClassName?: string;
  /** What stands below the row, in its group. */
  after?: ReactNode;
  /** The control. */
  children: ReactNode;
}) {
  const said = (typeof help === "string" ? [help] : (help ?? [])).filter(Boolean);
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset would need a legend around the badges and buttons
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would need a legend around the badges and buttons
    <div role="group" aria-labelledby={labelId}>
      <div className={ROW}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <Label
              id={labelId}
              htmlFor={htmlFor}
              className="mr-1 text-sm leading-5 font-medium text-foreground"
            >
              {label}
            </Label>
            {beside}
          </div>
          {said.map((paragraph) => (
            <p
              key={paragraph}
              className="mt-1.5 max-w-prose text-xs-plus leading-relaxed text-muted-foreground"
            >
              {paragraph}
            </p>
          ))}
          {under}
        </div>
        <div className={cn("min-w-0", controlClassName)}>{children}</div>
      </div>
      {after}
    </div>
  );
}
