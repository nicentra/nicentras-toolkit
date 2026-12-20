import { browser } from "wxt/browser";
import { PageHeader } from "@/ui/page-header";
import { DanbooruNhancedOptions } from "../../tools/danbooru-nhanced/Options";
import { EhNhancedOptions } from "../../tools/eh-nhanced/Options";
import { MediaToolkitOptions } from "../../tools/media-toolkit/Options";

/** The extension's options: a section for each tool. */
export function App() {
  const { name, version } = browser.runtime.getManifest();
  return (
    <main className="mx-auto max-w-5xl px-6 pt-10 pb-16">
      <PageHeader name={name} version={version} />
      <div className="space-y-9">
        <MediaToolkitOptions />
        <DanbooruNhancedOptions index={1} />
        <EhNhancedOptions index={2} />
      </div>
    </main>
  );
}
