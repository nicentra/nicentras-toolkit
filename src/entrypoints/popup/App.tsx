import { browser } from "wxt/browser";
import { PageHeader } from "@/ui/page-header";
import { MediaToolkitPopup } from "../../tools/media-toolkit/Popup";

/** What the toolbar button opens: a block for each tool. */
export function App() {
  const { name, version } = browser.runtime.getManifest();
  return (
    <main className="p-4">
      <PageHeader name={name} version={version} where="popup" />
      <div className="space-y-4">
        <MediaToolkitPopup />
      </div>
    </main>
  );
}
