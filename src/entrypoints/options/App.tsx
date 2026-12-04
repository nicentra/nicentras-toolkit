import { browser } from "wxt/browser";
import { MediaToolkitOptions } from "../../tools/media-toolkit/Options";

/** The extension's options: a section for each tool. */
export function App() {
  const { name, version } = browser.runtime.getManifest();
  return (
    <main>
      <h1>{name}</h1>
      <p className="version">Version {version}</p>
      <MediaToolkitOptions />
    </main>
  );
}
