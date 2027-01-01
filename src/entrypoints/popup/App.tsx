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
 * jump down as it came. Until then they take their room and nothing else. Not
 * by `visibility`, which a button's own transition has follow some frames
 * late: it would be gone from under a click when the rest is there.
 */
export function App() {
  const { name, version } = browser.runtime.getManifest();
  const [known, setKnown] = useState(false);
  const isKnown = useCallback(() => setKnown(true), []);
  return (
    <main className="p-4">
      <PageHeader name={name} version={version} where="popup" />
      <div inert={!known} className={cn("space-y-4", !known && "opacity-0")}>
        <ShokoNhancedPopup onKnown={isKnown} />
        <MediaToolkitPopup />
      </div>
    </main>
  );
}
