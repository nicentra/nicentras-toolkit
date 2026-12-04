import { browser } from "wxt/browser";
import { PageHeader } from "@/ui/page-header";
import { MediaToolkitOptions } from "../../tools/media-toolkit/Options";

/** The extension's options: a section for each tool. */
export function App() {
  const { name, version } = browser.runtime.getManifest();
  return (
    <main className="mx-auto max-w-3xl px-6 pt-10 pb-16">
      <PageHeader name={name} version={version} />
      <div className="space-y-9">
        <MediaToolkitOptions />
      </div>
    </main>
  );
}
