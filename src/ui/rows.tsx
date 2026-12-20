// Of Media Toolkit's `src/frontend/src/components/settings/interface-section-rows.tsx`,
// what the extension's pages use, as the app has it: a row of a tool's section
// whose setting counts as it is changed, as the app's "Interface" does.
/**
 * The rows "Interface" on the Settings page is drawn with: a row of a label,
 * its help and its control, a switch, a choice, an amount on a slider, an
 * arrangement with its way to arrange and reset it.
 */
import { type ReactNode, useId } from "react";
import { OnOff } from "@/ui/controls";
import { SettingsRow } from "@/ui/section-card";

/**
 * A row of "Interface": its label, what it does and its control, which is
 * handed the ids its label and the control go by.
 */
export function Row({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: (ids: { id: string; labelId: string }) => ReactNode;
}) {
  const id = useId();
  const labelId = `${id}-label`;
  return (
    <SettingsRow labelId={labelId} htmlFor={id} label={label} help={help}>
      {children({ id, labelId })}
    </SettingsRow>
  );
}

export function Flag({
  label,
  help,
  on,
  onChange,
}: {
  label: string;
  help?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Row label={label} help={help}>
      {({ id }) => <OnOff id={id} on={on} onChange={onChange} />}
    </Row>
  );
}
