import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/select";

/**
 * A select of a few choices, from a record of each choice to what it is
 * called, in the record's order. Only a choice of the record is handed on.
 * Its trigger is named by `labelledBy`, the id of its label, or by `label`.
 */
export function ChoiceSelect<T extends string>({
  items,
  value,
  onChange,
  id,
  labelledBy,
  label,
  size,
  className,
  disabled,
}: {
  /** What each choice is called. */
  items: Record<T, string>;
  value: T;
  onChange: (next: T) => void;
  /** The trigger's id, which a label's `htmlFor` names. */
  id?: string;
  labelledBy?: string;
  label?: string;
  size?: "sm" | "default";
  /** The trigger's width, as `w-56`. */
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => {
        if (next !== null && next in items) onChange(next as T);
      }}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        aria-labelledby={labelledBy}
        aria-label={label}
        size={size}
        className={className}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries<string>(items).map(([choice, text]) => (
          <SelectItem key={choice} value={choice}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
