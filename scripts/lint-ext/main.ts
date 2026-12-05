// `pnpm run lint:ext`: web-ext's lint of the built extension, as Mozilla's add-on
// site runs it, which fails on any error and on any warning that is not on the
// list of known ones (`known-warnings.ts`).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Judged, judge, type Report } from "./judge.ts";
import { KNOWN_WARNINGS } from "./known-warnings.ts";

const ROOT = resolve(import.meta.dirname, "../..");
/** Where `pnpm run build` puts the extension. */
const BUILT = resolve(ROOT, ".output/firefox-mv3");
const WEB_EXT = resolve(ROOT, "node_modules/web-ext/bin/web-ext.js");
/** What ends a line where web-ext counts lines: also U+2028 and U+2029, as in JavaScript. */
const LINE_BREAK = new RegExp(`\r\n|[\r\n${String.fromCharCode(0x2028, 0x2029)}]`);

// The extension is in no store: Mozilla signs it and its owner hands it out
// (`--self-hosted`), which is what lets it name where its updates are
// (`update_url`), an error for one that Mozilla hosts.
const run = spawnSync(
  process.execPath,
  [WEB_EXT, "lint", "--self-hosted", "--source-dir", BUILT, "--output", "json"],
  { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);

let report: Report;
try {
  report = JSON.parse(run.stdout);
} catch {
  // web-ext did not get as far as a report: say what it said.
  process.stdout.write(run.stdout ?? "");
  process.stderr.write(run.stderr ?? "");
  console.error(
    `web-ext's lint gave no report${run.error ? `: ${run.error.message}` : ""}`,
  );
  process.exit(1);
}

const lines = new Map<string, string[]>();
const verdict = judge(
  report,
  (file, line) => {
    if (!lines.has(file)) {
      let text: string[] = [];
      try {
        text = readFileSync(resolve(BUILT, file), "utf8").split(LINE_BREAK);
      } catch {
        // A file that cannot be read has no known warning in it.
      }
      lines.set(file, text);
    }
    return lines.get(file)?.[line - 1];
  },
  KNOWN_WARNINGS,
);

const where = ({ message }: Judged) =>
  [message.file, message.line, message.column]
    .filter((part) => part !== undefined)
    .join(":");

for (const judged of verdict.known) {
  console.log(
    `Known, let through: ${judged.message.code} at ${where(judged)}: ${judged.known?.what}`,
  );
}
for (const entry of verdict.unseen) {
  console.log(`Known, and not found any more (it can go from the list): ${entry.what}`);
}
for (const judged of [...verdict.failing, ...verdict.notices]) {
  const { message } = judged;
  console.log("");
  console.log(`${judged.kind.toUpperCase()} ${message.code}: ${message.message}`);
  if (where(judged)) console.log(`  ${where(judged)}`);
  if (message.description) console.log(`  ${message.description}`);
  if (judged.why) console.log(`  ${judged.why}`);
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
console.log("");
console.log(
  `web-ext's lint: ${count(report.errors.length, "error")}, ` +
    `${count(report.warnings.length, "warning")} (${verdict.known.length} known), ` +
    `${count(report.notices.length, "notice")}.`,
);
if (!verdict.passes) {
  console.error(
    "Failed: every error, and every warning that is not on the list in " +
      "scripts/lint-ext/known-warnings.ts, fails the lint.",
  );
  process.exit(1);
}
