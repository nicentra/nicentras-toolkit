// The colour the account chose for its X, for what the tool draws in X's
// pages: kept in `--tnx-accent` on `<html>`, with the colour that words on it
// have (`--tnx-on-accent`), which `page.css` takes. It is read as a button or
// a toast is drawn, as the page is drawn by script and the owner may choose
// another while it is open. Where the page shows none, it is X's blue.
import { type Accent, accentOf } from "./x";

const WHITE = "#fff";
/** X's dark words, of its light theme. */
const DARK = "rgb(15, 20, 25)";

/** The words on each accent: dark where white ones would be harder to read than on X's blue (3:1). */
const WORDS: Record<Accent, string> = {
  "rgb(29, 155, 240)": WHITE,
  "rgb(255, 212, 0)": DARK,
  "rgb(249, 24, 128)": WHITE,
  "rgb(120, 86, 255)": WHITE,
  "rgb(255, 122, 0)": DARK,
  "rgb(0, 186, 124)": DARK,
};

/** Read the accent of X's page again, and have what the tool draws take it. */
export function takeAccent(document: Document): void {
  const accent = accentOf(document) ?? "rgb(29, 155, 240)";
  const { style } = document.documentElement;
  if (style.getPropertyValue("--tnx-accent") === accent) return;
  style.setProperty("--tnx-accent", accent);
  style.setProperty("--tnx-on-accent", WORDS[accent]);
}
