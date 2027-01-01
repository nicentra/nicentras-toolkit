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
import { ASKED, keepShoko, LIBRARY } from "./library";
import { ask } from "./messages";
import { getShoko, type Shoko, watchShoko } from "./settings";

const KEPT = { get: getShoko, watch: watchShoko };

/** Keep a change, and have the icons of the open tabs go by it. */
async function keep(changes: Partial<Shoko>): Promise<void> {
  await keepShoko(changes);
  // The icons follow the next page that is opened, where this is not heard.
  ask("remark").catch(() => undefined);
}

/**
 * The owner's Shoko: where it is and its API key, each kept on leaving its
 * field; the leave to reach its address where Firefox has not given it; the
 * test of the connection, which asks it for its series; and how many of them
 * are known, and since when. That test, which sets the tool up, has Firefox
 * ask for the `sites` it does not let the tool into yet, in the same question.
 */
export function ShokoSettings({
  onFailed,
  sites,
}: {
  onFailed: (words: string) => void;
  sites: readonly string[];
}) {
  const ids = useId();
  const server = useServer({
    name: "Shoko",
    example: "http://localhost:8111",
    store: KEPT,
    keep,
    ask: () => ask("askLibrary"),
    onFailed,
    alongside: sites,
  });
  const library = useKeptValue(LIBRARY);
  // What a page of a site had asked, where nobody asked here since.
  const standing = standingOf(server, useKeptValue(ASKED));

  if (!server.kept)
    return (
      <ToolGroup id="shoko" title="Shoko">
        <div className="px-5 py-4">
          <Standing tone="busy">Reading Shoko's settings…</Standing>
        </div>
      </ToolGroup>
    );

  const count = library?.series.length ?? 0;
  return (
    <>
      <ToolGroup
        id="shoko"
        title="Shoko"
        blurb="Where your Shoko is. It is only ever asked what it has: nothing is changed in it, and nothing of it goes to a site. Where a page is AniList's, AniList is asked for the series' number on MyAnimeList, without your account."
        saying={standing?.tone === "danger"}
      >
        <ServerFields
          server={server}
          standing={standing}
          unreachable="Firefox does not let the extension reach Shoko at this address yet, so it is not asked for your series."
          addressHelp="An http:// or https:// address. Emptying it forgets your library here."
          keyHelp="Made in Shoko's settings, under API Keys. Kept unencrypted in the extension's storage."
          keyPlaceholder="Shoko asks for one"
        />
      </ToolGroup>
      <ToolGroup id="library" title="Your library">
        <FoundSettingsRow
          labelId={`${ids}-library-label`}
          label="Series it knows of"
          beside={
            library && (
              <Badge variant="muted">{`${count.toLocaleString("en")} series`}</Badge>
            )
          }
          help={
            library
              ? `As of ${when(library.at)}. Shoko is asked again by itself as you open a page about a series, where that is more than 15 minutes ago.`
              : "Not known yet. Shoko is asked as you open a page about a series."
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
    </>
  );
}
