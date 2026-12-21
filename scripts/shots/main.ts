// `pnpm run shots`: pictures of the extension's pages in the states worth
// looking at before a change to how they look is merged (#19), each at the
// widths of its page, in `.output/shots`. It builds the extension, and brings
// each state about in the browser tests' own Firefox against their stand-ins
// (`scene.ts`), fresh for each state. It is no test: it asserts nothing of a
// picture, and a state that fails is said, pictured as it stood, and passed.
//
//   pnpm run shots                        every state
//   pnpm run shots -- media-toolkit sent  the states of a tool, a name or a page
//   pnpm run shots -- '*.preview*'        the states whose id matches
//   pnpm run shots -- --list              the states' ids, without building
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import {
  duplicateIds,
  failedFileOf,
  fileOf,
  idOf,
  isFileOf,
  pick,
  WINDOWS,
} from "./pick.ts";
import { fitWindow, openScene, picture, type Scene } from "./scene.ts";
import { STATES } from "./states.ts";

const ROOT = resolve(import.meta.dirname, "../..");
/** Where the pictures go: beside the build they are of, which git ignores. */
const OUT = resolve(ROOT, ".output/shots");

const words = process.argv.slice(2).filter((word) => word !== "--");

const twice = duplicateIds(STATES);
if (twice.length) {
  console.error(`More than one state has the id ${twice.join(", ")}.`);
  process.exit(1);
}
if (words.includes("--list")) {
  for (const state of STATES) console.log(idOf(state));
  process.exit(0);
}
const { picked, unknown } = pick(STATES, words);
if (unknown.length) {
  console.error(
    `No state is named ${unknown.map((word) => `"${word}"`).join(", ")}. The states:\n${STATES.map((state) => `  ${idOf(state)}`).join("\n")}`,
  );
  process.exit(1);
}

const build = spawnSync("pnpm run build", { cwd: ROOT, shell: true, stdio: "inherit" });
if (build.status !== 0) {
  console.error("The extension did not build: no picture was taken.");
  process.exit(1);
}

// The pictures of the states taken now are replaced; of the others, kept.
mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) {
  if (file.endsWith(".png") && picked.some((state) => isFileOf(state, file)))
    rmSync(resolve(OUT, file));
}

const failed: string[] = [];
let written = 0;
for (const state of picked) {
  const began = Date.now();
  const took = () => `${Math.round((Date.now() - began) / 1000)} s`;
  let scene: (Scene & { close(): Promise<void> }) | undefined;
  try {
    scene = await openScene();
    const windows = Object.entries(WINDOWS[state.page]).filter(
      ([label]) => !state.windows || state.windows.includes(label),
    );
    await fitWindow(scene.driver, windows[0]?.[1] ?? 1280);
    await state.reach(scene);
    const files: string[] = [];
    for (const [label, width] of windows) {
      await fitWindow(scene.driver, width);
      const file = fileOf(state, label);
      writeFileSync(
        resolve(OUT, file),
        await picture(scene.driver, state, width),
        "base64",
      );
      files.push(file);
    }
    written += files.length;
    console.log(`✓ ${idOf(state)} (${took()}): ${files.join(", ")}`);
  } catch (error) {
    failed.push(idOf(state));
    const said = (error instanceof Error ? error.message : String(error)).split(
      "\n",
    )[0];
    let shown = "";
    if (scene) {
      const file = failedFileOf(state);
      try {
        writeFileSync(
          resolve(OUT, file),
          await scene.driver.takeScreenshot(),
          "base64",
        );
        shown = ` What the window showed: ${file}.`;
      } catch {
        // The browser is gone: there is nothing to picture.
      }
    }
    console.log(`✗ ${idOf(state)} (${took()}): ${said}${shown}`);
  } finally {
    await scene?.close();
  }
}

const where = relative(process.cwd(), OUT) || OUT;
console.log(
  `\n${written} picture${written === 1 ? "" : "s"} of ${picked.length - failed.length} state${picked.length - failed.length === 1 ? "" : "s"} in ${where}.`,
);
if (failed.length) console.log(`Failed: ${failed.join(", ")}.`);
// A check or a sending that a state left under way holds a stand-in's timer:
// nothing of it is wanted once the pictures are taken.
process.exit(failed.length ? 1 : 0);
