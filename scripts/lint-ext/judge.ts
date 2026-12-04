// What web-ext's lint found, sorted into what is known and allowed and what
// fails `pnpm run lint:ext`. The list of known warnings is `known-warnings.ts`.

/** One message of web-ext's report (`web-ext lint --output json`). */
export type Message = {
  code: string;
  message: string;
  description?: string;
  file?: string;
  line?: number;
  column?: number;
};

/** The report as web-ext writes it with `--output json`. */
export type Report = {
  errors: Message[];
  warnings: Message[];
  notices: Message[];
};

/**
 * A warning that is allowed: someone read the code it points at and showed
 * whose it is.
 *
 * The code is written as it stands in the built chunk, with the names the
 * minifier chose replaced, since another build chooses other ones:
 *
 * - `{}` is any name;
 * - `{x}` is a name, and the same one wherever `{x}` stands again, in
 *   `before` and in `flagged`;
 * - a backtick, a quote or a double quote stands for any of the three;
 * - everything else stands for itself, spaces included.
 */
export type KnownWarning = {
  /** The warning's code, as web-ext says it (`UNSAFE_VAR_ASSIGNMENT`). */
  code: string;
  /** The file in the build, where `*` is any part of a name (`chunks/*.js`). */
  file: string;
  /** The code web-ext points at: it starts at the warning's line and column. */
  flagged: string;
  /** The code that stands right before it, on the same line. */
  before: string;
  /** How many of these one file may have. More fail. */
  most: number;
  /** In a few words, for the line printed for each one let through. */
  what: string;
  /** Whose code it is and why it is safe, with what shows it. */
  reason: string;
};

/** A message, and why it is let through or why it fails. */
export type Judged = {
  kind: "error" | "warning" | "notice";
  message: Message;
  /** The known warning it is, for one let through. */
  known?: KnownWarning;
  /** Why a warning that looks like a known one fails all the same. */
  why?: string;
};

export type Verdict = {
  passes: boolean;
  /** Known warnings, let through. */
  known: Judged[];
  /** Notices, which are printed and fail nothing. */
  notices: Judged[];
  /** Errors, and warnings that are not known: each of them fails the lint. */
  failing: Judged[];
  /** Known warnings that the report no longer has, so the list can lose them. */
  unseen: KnownWarning[];
};

/** The text of a line of a file of the build (the first line is 1). */
export type LineOf = (file: string, line: number) => string | undefined;

/** Sorts web-ext's report against the list of known warnings. */
export function judge(report: Report, lineOf: LineOf, known: KnownWarning[]): Verdict {
  const counted = new Map<string, number>();
  const verdict: Verdict = {
    passes: true,
    known: [],
    notices: report.notices.map((message) => ({ kind: "notice", message })),
    failing: report.errors.map((message) => ({ kind: "error", message })),
    unseen: [],
  };
  for (const message of report.warnings) {
    const entry = known.find((one) => isAt(one, message, lineOf));
    if (!entry) {
      verdict.failing.push({ kind: "warning", message });
      continue;
    }
    const key = JSON.stringify([known.indexOf(entry), message.file]);
    const count = (counted.get(key) ?? 0) + 1;
    counted.set(key, count);
    if (count > entry.most) {
      verdict.failing.push({
        kind: "warning",
        message,
        known: entry,
        why: `${message.file} may have ${entry.most} of "${entry.what}", and this is one more`,
      });
    } else {
      verdict.known.push({ kind: "warning", message, known: entry });
    }
  }
  verdict.unseen = known.filter(
    (entry) => !verdict.known.some((j) => j.known === entry),
  );
  verdict.passes = verdict.failing.length === 0;
  return verdict;
}

/** Whether a warning is this known one: its code, its file, and its code there. */
function isAt(entry: KnownWarning, message: Message, lineOf: LineOf): boolean {
  const { file, line, column } = message;
  if (message.code !== entry.code || file === undefined) return false;
  if (line === undefined || column === undefined) return false;
  if (!fileMatches(entry.file, file)) return false;
  const text = lineOf(file, line);
  if (text === undefined) return false;
  // web-ext counts columns from 1.
  const at = column - 1;
  for (const found of text.matchAll(shapeOf(entry))) {
    if (found.indices?.groups?.flagged?.[0] === at) return true;
  }
  return false;
}

function fileMatches(pattern: string, file: string): boolean {
  const parts = pattern.split("*").map(escaped);
  return new RegExp(`^${parts.join("[^/]*")}$`).test(file);
}

const shapes = new WeakMap<KnownWarning, RegExp>();

/** The known warning's code as a regular expression, its flagged part a group. */
export function shapeOf(entry: KnownWarning): RegExp {
  const kept = shapes.get(entry);
  if (kept) return kept;
  const named = new Set<string>();
  const part = (code: string) =>
    code
      .split(/(\{\w*\}|[`'"])/)
      .map((piece) => {
        if (/^[`'"]$/.test(piece)) return "[`'\"]";
        const name = /^\{(\w*)\}$/.exec(piece)?.[1];
        if (name === undefined) return escaped(piece);
        if (name === "") return NAME;
        if (name === "flagged")
          throw new Error("{flagged} is not a name a shape can use");
        if (named.has(name)) return `\\k<${name}>`;
        named.add(name);
        return `(?<${name}>${NAME})`;
      })
      .join("");
  const shape = new RegExp(
    `${part(entry.before)}(?<flagged>${part(entry.flagged)})`,
    "dg",
  );
  shapes.set(entry, shape);
  return shape;
}

/** A name in JavaScript as a minifier writes one. */
const NAME = "[A-Za-z_$][\\w$]*";

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
}
