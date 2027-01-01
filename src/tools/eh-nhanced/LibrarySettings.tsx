import { RefreshCw } from "lucide-react";
import { useId } from "react";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { FoundSettingsRow } from "@/ui/found-rows";
import { ServerFields, standingOf, useServer } from "@/ui/server-fields";
import { Standing } from "@/ui/standing";
import { ToolGroup } from "@/ui/tool-group";
import { useKeptValue } from "@/ui/use-kept-value";
import { when } from "@/ui/when";
import { ASKED, keepLanraragi, LIBRARY } from "./library";
import { ask } from "./messages";
import { getLanraragi, watchLanraragi } from "./settings";
import type { Say } from "./TagLists";

const KEPT = { get: getLanraragi, watch: watchLanraragi };

/**
 * The owner's LANraragi (#105): where it is and its API key, each kept on
 * leaving its field; the leave to reach its address where Firefox has not
 * given it; the test of the connection, which asks it for its archives; and
 * how many of them are known, and since when.
 */
export function LibrarySettings({ say }: { say: Say }) {
  const ids = useId();
  const server = useServer({
    name: "LANraragi",
    example: "http://localhost:3000",
    store: KEPT,
    keep: keepLanraragi,
    ask: () => ask("askLibrary"),
    onFailed: (words) => say("danger", words),
  });
  const library = useKeptValue(LIBRARY);
  // What a page of the site had asked, where nobody asked here since.
  const standing = standingOf(server, useKeptValue(ASKED));

  if (!server.kept)
    return (
      <ToolGroup id="lanraragi" title="LANraragi">
        <div className="px-5 py-4">
          <Standing tone="busy">Reading LANraragi's settings…</Standing>
        </div>
      </ToolGroup>
    );

  return (
    <ToolGroup
      id="lanraragi"
      title="LANraragi"
      blurb="Marks the galleries you have in your LANraragi, and those you have an earlier version of. To tell versions apart, the numbers and tokens of your library's galleries, and of those a page lists, are sent to E-Hentai's API, without your account."
      saying={standing?.tone === "danger"}
    >
      <ServerFields
        server={server}
        standing={standing}
        unreachable="Firefox does not let the extension reach LANraragi at this address yet, so it is not asked for your library."
        addressHelp="An http:// or https:// address. Emptying it forgets your library here."
        keyHelp="Kept unencrypted in the extension's storage, and left out of exports."
        keyPlaceholder="Only if LANraragi asks for one"
      />
      <FoundSettingsRow
        labelId={`${ids}-library-label`}
        label="Your library"
        beside={
          library && (
            <Badge variant="muted">{`${library.told.toLocaleString("en")} of ${library.total.toLocaleString("en")} ${library.total === 1 ? "archive" : "archives"}`}</Badge>
          )
        }
        help={
          library
            ? `As of ${when(library.at)}. An archive counts where a source: tag or its file's name tells its gallery. It is asked again by itself as you open a page of the site.`
            : "Not known yet. An archive's gallery is told by a source: tag or by its file's name."
        }
      >
        <Button
          variant="outline"
          size="sm"
          disabled={server.asking || !server.kept.url}
          onClick={server.askNow}
        >
          <RefreshCw />
          Ask again now
        </Button>
      </FoundSettingsRow>
    </ToolGroup>
  );
}
