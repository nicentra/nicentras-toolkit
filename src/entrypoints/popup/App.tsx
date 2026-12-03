import { browser } from "wxt/browser";

/** What the toolbar button opens. It holds no tool yet. */
export function App() {
  const { name, version } = browser.runtime.getManifest();
  return (
    <main>
      <h1>{name}</h1>
      <p>Hello, world.</p>
      <p className="version">Version {version}</p>
    </main>
  );
}
