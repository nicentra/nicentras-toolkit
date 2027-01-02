// The tool in E-Hentai's and ExHentai's pages, which its content script starts
// on every page of theirs, and which acts on what it finds there. Where the
// page has the site's search (`#f_search` in a form): the submit hook and the
// "Query Builder" button. Where it has a list of galleries, a button of each
// that sends its torrent to the owner's torrent application; on a gallery's
// page, the pop-up of its torrents; on both, the marks of the galleries that
// were sent, or are in the owner's library; on a gallery's torrents page, a
// button of each torrent. Wherever it acts, the gear that opens the tool's
// settings.
import { Settings as Gear } from "lucide";
import { h } from "@/page/h";
import { counted } from "../lists";
import { ask } from "../messages";
import { buildQuery, parseQuery } from "../query";
import { TORRENTS_PAGE } from "../site";
import { openQueryBuilder } from "./builder";
import { installGalleryLink } from "./gallery";
import { type Kept, readKept } from "./kept";
import { installListButtons } from "./list";
import { installMarks } from "./marks";
import { icon, say, siteButton } from "./parts";
import { followTorrentApp } from "./send-names";
import { installTorrentButtons } from "./torrents";

export async function start(): Promise<void> {
  await followTorrentApp();
  if (location.pathname === TORRENTS_PAGE) {
    document.documentElement.classList.add("nexh-ui");
    installTorrentButtons();
    installGear();
    return;
  }
  // Nothing waits for these: the marks come once what is kept is read.
  const hasList = installListButtons();
  const hasGallery = installGalleryLink();
  const hasMarks = installMarks();
  if (hasList || hasGallery || hasMarks) {
    document.documentElement.classList.add("nexh-ui");
    installGear();
  }

  const field = document.getElementById("f_search");
  const form = field instanceof HTMLInputElement ? field.form : null;
  if (!(field instanceof HTMLInputElement) || !form) return;
  const kept = await readKept();
  document.documentElement.classList.add("nexh-ui");
  installSubmitHook(form, field, kept);
  installBuilderButton(form, field, kept);
  installGear();
}

/**
 * Rewrite the search in its canonical form, in the script's order, as it is
 * submitted, and count its tags. It runs after the site's `search_presubmit`
 * (the onclick of its Search button), which disables an empty field so that
 * the address has no empty search, and before the browser reads the form.
 * Paging links are links, which submit nothing and count nothing.
 */
export function installSubmitHook(
  form: HTMLFormElement,
  field: HTMLInputElement,
  kept: Kept,
): void {
  form.addEventListener("submit", () => {
    const original = field.value;
    if (!original.trim()) return;
    field.removeAttribute("disabled");
    const state = parseQuery(original);
    // Written now, before the page is left: the storage is asked within this call.
    kept.keep({ counts: counted(kept.now.counts, state) }).catch(() => undefined);
    const rebuilt = buildQuery(state);
    if (rebuilt && rebuilt !== original) field.value = rebuilt;
  });
}

/** "Query Builder", in the site's look, left of the site's Search button. */
function installBuilderButton(
  form: HTMLFormElement,
  field: HTMLInputElement,
  kept: Kept,
): void {
  const search = form.querySelector('input[type="submit"]');
  if (!search || document.getElementById("nexh_qb_btn")) return;
  search.before(
    siteButton(
      "Query Builder",
      () =>
        openQueryBuilder({
          field,
          form,
          kept,
          suggest: (text) => ask("suggest", { text }),
        }),
      "nexh_qb_btn",
    ),
  );
}

/**
 * The gear at the bottom right of the page, in the page's colours, which
 * opens the tool's section of the options page through the background
 * script: a content script cannot open it.
 */
function installGear(): void {
  if (document.getElementById("nexh_gear")) return;
  const cs = getComputedStyle(document.body);
  const gear = h(
    "button",
    {
      type: "button",
      id: "nexh_gear",
      title: "EH nHanced settings",
      "aria-label": "EH nHanced settings",
      on: {
        click: () => {
          ask("openOptions").catch(() =>
            say("The extension's options could not be opened.", "error"),
          );
        },
      },
    },
    icon(Gear),
  );
  gear.style.background = cs.backgroundColor;
  gear.style.color = cs.color;
  gear.style.borderColor = cs.color;
  document.body.append(gear);
}
