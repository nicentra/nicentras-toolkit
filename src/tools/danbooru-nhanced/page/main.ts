// The tool in Danbooru's page, which its content script starts: the filter
// bar, the tags' buttons and the gear that opens the tool's settings. What
// the settings say is read before anything is drawn, and a change of them,
// made on the options page or in another tab, counts at once.
import { Settings as Gear } from "lucide";
import { ask } from "../messages";
import { userOf } from "../query";
import * as settings from "../settings";
import { SETTING_NAMES, type SettingName } from "../settings";
import { initFilterBar } from "./filter-bar";
import { h, icon } from "./h";
import { toast } from "./overlays";
import { initTagButtons, showTagButtons } from "./tag-buttons";

export async function start(): Promise<void> {
  const kept = await settings.getAll();
  document.documentElement.classList.add("dbx-ui");

  const openOptions = () => {
    ask("openOptions").catch(() =>
      toast("The extension's options could not be opened.", "error"),
    );
  };
  const bar = initFilterBar({
    user: userOf(document.body),
    kept,
    onManage: openOptions,
  });
  if (bar) initTagButtons(bar);
  showTagButtons(kept.tagButtons);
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
        break;
      case "tagButtons":
        showTagButtons(kept.tagButtons);
        break;
      default:
        break;
    }
  };
  for (const name of SETTING_NAMES) {
    settings.watch(name, (value) => {
      Object.assign(kept, { [name]: value });
      changed(name);
    });
  }
}
