import { browser } from "wxt/browser";
import { MediaToolkitPopup } from "../../tools/media-toolkit/Popup";

/** What the toolbar button opens: a block for each tool. */
export function App() {
  const { name, version } = browser.runtime.getManifest();
  return (
    <main>
      <h1>{name}</h1>
      <p className="version">Version {version}</p>
      <MediaToolkitPopup />
    </main>
  );
}
