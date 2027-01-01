// The tool in Danbooru's page, which its content script starts: the filter
// bar with the preview's two toggles, the tags' buttons, the preview, and the
// gear that opens the tool's settings. What the settings say is read before
// anything is drawn, and a change of them, made on the options page, in
// another tab or here, counts at once: what is drawn is drawn again, and
// what the preview reads as it goes is read at its next use.
import { Settings as Gear } from "lucide";
import { browser } from "wxt/browser";
import * as pixivSettings from "../../pixiv-nhanced/settings";
import * as twitterSettings from "../../twitter-nhanced/settings";
import { ask } from "../messages";
import { userOf } from "../query";
import * as settings from "../settings";
import {
  readSetting,
  SETTING_NAMES,
  type SettingName,
  type Settings,
} from "../settings";
import { type FilterBar, initFilterBar } from "./filter-bar";
import { h, icon } from "./h";
import { createNewInSearches } from "./new-posts";
import { toast } from "./overlays";
import { type Preview, startPreview } from "./preview/preview";
import { createToggles } from "./preview/toggles";
import { initTagButtons, showTagButtons } from "./tag-buttons";

export async function start({
  navigate,
  privateWindow = browser.extension.inIncognitoContext,
  signal,
}: {
  /** Go to another page of the site: a test's stand-in for the browser's. */
  navigate?: (url: string) => void;
  /** Whether the page is in a private window, which the new posts leave no trace of. */
  privateWindow?: boolean;
  /** Takes the preview's listeners on the page away once it is aborted: a test's. */
  signal?: AbortSignal;
} = {}): Promise<Preview> {
  const kept = await settings.getAll();
  document.documentElement.classList.add("dbx-ui");
  const user = userOf(document.body);

  // A change made in the page counts here at once, and is kept for every
  // other page; a value that is kept already is not written again.
  const keep = (values: Partial<Settings>) => {
    const changed: Partial<Settings> = {};
    for (const [name, value] of Object.entries(values) as [SettingName, unknown][]) {
      const next = readSetting(name, value);
      if (JSON.stringify(next) === JSON.stringify(kept[name])) continue;
      Object.assign(kept, { [name]: next });
      Object.assign(changed, { [name]: next });
    }
    if (Object.keys(changed).length)
      settings
        .setSome(changed)
        .catch(() => toast("The change could not be kept.", "error"));
  };

  const openOptions = () => {
    ask("openOptions").catch(() =>
      toast("The extension's options could not be opened.", "error"),
    );
  };
  const toggles = createToggles({
    kept,
    keep: (values) => {
      keep(values);
      if (values.hoverPreview === false) preview.triggers.cancel();
    },
  });
  let bar: FilterBar | null = null;
  const news = await createNewInSearches({
    user,
    kept,
    privateWindow,
    changed: () => bar?.sync(),
    signal,
  });
  bar = initFilterBar({
    user,
    kept,
    onManage: openOptions,
    toggles,
    news,
  });
  if (bar) initTagButtons(bar, signal);
  showTagButtons(kept.tagButtons);
  // A share of a source on Twitter copies a link at Twitter nHanced's address
  // (#76), and one on pixiv at Pixiv nHanced's (#80). Each follows where its
  // tool does, which the button's words say (#97).
  const linkHosts = {
    x: await twitterSettings.get("linkHost"),
    pixiv: await pixivSettings.get("linkHost"),
  };
  twitterSettings.watch("linkHost", (value) => {
    linkHosts.x = value;
  });
  pixivSettings.watch("linkHost", (value) => {
    linkHosts.pixiv = value;
  });
  const follows = {
    x: await twitterSettings.get("follow"),
    pixiv: await pixivSettings.get("follow"),
  };
  twitterSettings.watch("follow", (value) => {
    follows.x = value;
    preview.share.refresh();
  });
  pixivSettings.watch("follow", (value) => {
    follows.pixiv = value;
    preview.share.refresh();
  });
  const preview = startPreview({
    user,
    kept,
    keep,
    onSaved: (list) => {
      kept.savedSearches = list;
      bar?.sync();
    },
    navigate,
    linkHosts: () => linkHosts,
    follows: () => follows,
    signal,
  });
  document.body.append(
    h(
      "button",
      {
        type: "button",
        id: "dbx-settings-button",
        title: "Danbooru nHanced settings",
        "aria-label": "Danbooru nHanced settings",
        on: { click: openOptions },
      },
      icon(Gear),
    ),
  );

  const changed = (name: SettingName) => {
    switch (name) {
      case "toolbarItems":
        bar?.arrange();
        break;
      case "savedSearches":
        bar?.sync();
        void news.listChanged();
        break;
      case "tagButtons":
        showTagButtons(kept.tagButtons);
        break;
      case "hoverPreview":
        toggles.render();
        if (!kept.hoverPreview) preview.triggers.cancel();
        break;
      case "sound":
        toggles.render();
        break;
      case "showText":
        preview.lightbox.update();
        break;
      default:
        // The preview reads the rest as it goes.
        break;
    }
  };
  for (const name of SETTING_NAMES) {
    settings.watch(name, (value) => {
      Object.assign(kept, { [name]: value });
      changed(name);
    });
  }
  return preview;
}
