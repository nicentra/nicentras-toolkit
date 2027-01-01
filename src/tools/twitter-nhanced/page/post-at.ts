// What the page does when the background script asks which post the picture
// belongs to that the right-click menu was opened on (#100, `search.ts`): it
// finds the element, and its post by where it stands. Where it cannot tell,
// it says so in the tool's toast.
import { browser } from "wxt/browser";
import { pageMenus } from "../menus";
import { fromBackground, isPostAsk } from "../messages";
import { NO_POST_WORDS } from "../words";
import { say } from "./toast";
import { postIdAt } from "./x";

export function listenForSearch(): () => void {
  const heard = (message: unknown, sender: Parameters<typeof fromBackground>[0]) => {
    if (!isPostAsk(message) || !fromBackground(sender)) return undefined;
    const element = pageMenus().getTargetElement(message.target);
    const id = element && postIdAt(element);
    if (!id) say(NO_POST_WORDS, { failed: true });
    return Promise.resolve(id);
  };
  browser.runtime.onMessage.addListener(heard);
  return () => browser.runtime.onMessage.removeListener(heard);
}
