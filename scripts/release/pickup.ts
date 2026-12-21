// `pnpm run release:pickup`: what a release's run does before it has Mozilla
// sign the build. It asks Mozilla's add-on site, with the key the build is
// signed with, whether it has the built version already (`amo.ts`):
//
// - not there: nothing more; the build is to be signed (`pnpm run sign`);
// - there and signed: its signed build is downloaded into `.output/signed`,
//   where `pnpm run sign` would have put it, and the run goes on from there;
// - there and waiting for approval: it waits up to WEB_EXT_APPROVAL_TIMEOUT
//   milliseconds, as the signing does, and then fails with words that say so;
// - there and disabled, or an answer it does not understand: it fails.
//
// On GitHub Actions it says which in the step's output `signed` (`true` where
// the signed build was taken).
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Failure, pickUp } from "./amo.ts";
import type { BuiltManifest } from "./updates.ts";

const ROOT = resolve(import.meta.dirname, "../..");
/** Where `pnpm run build` puts the extension. */
const BUILT = resolve(ROOT, ".output/firefox-mv3/manifest.json");
/** Where `pnpm run sign` has web-ext put what Mozilla signed. */
const SIGNED = resolve(ROOT, ".output/signed");

function fail(why: string): never {
  // An annotation shows on the run's page, not only in the step's log.
  if (process.env.GITHUB_ACTIONS === "true") {
    console.log(`::error title=Mozilla's add-on site::${why.replaceAll("%", "%25")}`);
  } else {
    console.error(why);
  }
  process.exit(1);
}

function output(signed: boolean) {
  const file = process.env.GITHUB_OUTPUT;
  if (file) appendFileSync(file, `signed=${signed}\n`);
}

let manifest: BuiltManifest;
try {
  manifest = JSON.parse(readFileSync(BUILT, "utf8"));
} catch {
  fail("There is no built extension in .output/firefox-mv3: pnpm run build first.");
}
const { version } = manifest;
const id = manifest.browser_specific_settings?.gecko?.id;
if (!version || !id) fail("The built manifest names no version or no id for Firefox.");

// The key web-ext signs with, under web-ext's names for it.
const issuer = process.env.WEB_EXT_API_KEY;
const secret = process.env.WEB_EXT_API_SECRET;
if (!issuer || !secret) {
  fail(
    "No key of Mozilla's add-on site: WEB_EXT_API_KEY and WEB_EXT_API_SECRET are to be set.",
  );
}
const wait = process.env.WEB_EXT_APPROVAL_TIMEOUT ?? "0";
if (!/^\d+$/.test(wait)) {
  fail(`WEB_EXT_APPROVAL_TIMEOUT is to be milliseconds, not ${JSON.stringify(wait)}.`);
}

try {
  const found = await pickUp({
    id,
    version,
    key: { issuer, secret },
    waitFor: Number(wait),
  });
  if (found.state === "absent") {
    console.log(
      `Mozilla's add-on site has no ${version} of ${id} yet: it is to be signed.`,
    );
    output(false);
  } else {
    mkdirSync(SIGNED, { recursive: true });
    writeFileSync(resolve(SIGNED, found.name), found.bytes);
    console.log(
      `Mozilla's add-on site has ${version} signed: .output/signed/${found.name}, taken from there.`,
    );
    output(true);
  }
} catch (error) {
  if (error instanceof Failure) fail(error.message);
  throw error;
}
