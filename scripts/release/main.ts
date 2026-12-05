// `pnpm run release:files`: what a release has beside the packed extension. It
// gives the signed build its name among the release's files and writes the
// update manifest that offers it (`updates.ts`), both into `.output`.
//
// The signed build is the one `pnpm run sign` had Mozilla sign, in
// `.output/signed` under a name of Mozilla's, or the one that is in `.output`
// under its own name already: a release that has its signed build is not
// signed a second time, since Mozilla signs a version once.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import {
  type BuiltManifest,
  signedLink,
  signedName,
  updateManifest,
} from "./updates.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const OUTPUT = resolve(ROOT, ".output");
/** Where `pnpm run build` puts the extension. */
const BUILT = resolve(OUTPUT, "firefox-mv3/manifest.json");
/** Where `pnpm run sign` has web-ext put what Mozilla signed. */
const SIGNED = resolve(OUTPUT, "signed");

function fail(why: string): never {
  console.error(why);
  process.exit(1);
}

let manifest: BuiltManifest;
try {
  manifest = JSON.parse(readFileSync(BUILT, "utf8"));
} catch {
  fail("There is no built extension in .output/firefox-mv3: pnpm run build first.");
}
if (!manifest.version) fail("The built manifest names no version.");

const name = signedName(manifest.version);
const named = resolve(OUTPUT, name);
if (!existsSync(named)) {
  const signed = existsSync(SIGNED)
    ? readdirSync(SIGNED).filter((file) => file.endsWith(".xpi"))
    : [];
  const [only] = signed;
  if (only === undefined || signed.length !== 1) {
    fail(
      `Expected the one signed build of ${manifest.version} in .output/signed, and found ${signed.length}: pnpm run sign first.`,
    );
  }
  copyFileSync(resolve(SIGNED, only), named);
}

const sha256 = createHash("sha256").update(readFileSync(named)).digest("hex");
let updates: ReturnType<typeof updateManifest>;
try {
  updates = updateManifest(manifest, sha256);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
writeFileSync(resolve(OUTPUT, "updates.json"), `${JSON.stringify(updates, null, 2)}\n`);

console.log(`.output/${name}: the signed build, sha256 ${sha256}`);
console.log(
  `.output/updates.json: offers ${manifest.version} at ${signedLink(manifest)}`,
);
