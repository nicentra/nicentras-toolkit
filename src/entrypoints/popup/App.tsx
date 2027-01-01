import { useCallback, useState } from "react";
import { browser } from "wxt/browser";
import { PageHeader } from "@/ui/page-header";
import { cn } from "@/ui/utils";
import { MediaToolkitPopup } from "../../tools/media-toolkit/Popup";
import { ShokoNhancedPopup } from "../../tools/shoko-nhanced/Popup";

/**
 * What the toolbar button opens: a block for each tool that has something to
 * say there. Shoko nHanced's is there only over a page about a series, above
 * the others, so they are seen once it is known whether it is: they would
 * jump down as it came.
 */
export function App() {
  const { name, version } = browser.runtime.getManifest();
  const [known, setKnown] = useState(false);
  const isKnown = useCallback(() => setKnown(true), []);
  return (
    <main className="p-4">
      <PageHeader name={name} version={version} where="popup" />
      <div className={cn("space-y-4", !known && "invisible")}>
        <ShokoNhancedPopup onKnown={isKnown} />
        <MediaToolkitPopup />
      </div>
    </main>
  );
}
