import { Eraser } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { FoundFlag, FoundSettingsRow } from "@/ui/found-rows";
import { ToolGroup } from "@/ui/tool-group";
import { countSeen, forgetSeen, LIMIT, watchRecord } from "./seen";
import type { Settings } from "./settings";

/** A count of works, in words: "1 work", "1,234 works". */
const works = (count: number) =>
  `${count.toLocaleString("en")} ${count === 1 ? "work" : "works"}`;

/** How many works the tool remembers, as a tab of pixiv writes them down. Null until read. */
function useSeenCount(): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let asked = 0;
    const look = () => {
      const now = (asked += 1);
      countSeen().then(
        (counted) => {
          if (now === asked) setCount(counted);
        },
        () => undefined,
      );
    };
    look();
    const stop = watchRecord(look);
    return () => {
      asked += 1;
      stop();
    };
  }, []);
  return count;
}

/**
 * The group of the feed of followed artists (#108): whether it shows where
 * the owner left off, and how many works it remembers for that, which a
 * button forgets, after a question.
 */
export function LeftOff({
  kept,
  keep,
  onFailed,
}: {
  kept: Settings;
  keep: (values: Partial<Settings>) => void;
  onFailed: (words: string) => void;
}) {
  const ids = useId();
  const count = useSeenCount();
  const [asking, setAsking] = useState(false);

  const forget = () => {
    setAsking(false);
    forgetSeen().catch(() => onFailed("The works could not be forgotten."));
  };

  return (
    <ToolGroup
      id="left-off"
      title="Where you left off"
      blurb="In the feed of the artists you follow, and in its R-18 one. A visit goes on until you have not looked at the feed for an hour."
    >
      <FoundFlag
        label="Show where I left off"
        help="The works you saw on an earlier visit are dimmed, the first of them says when you were there, and a count at the top says how many are new. Off, nothing is shown, and nothing more is remembered."
        on={kept.leftOff}
        onChange={(leftOff) => keep({ leftOff })}
      />
      <FoundSettingsRow
        labelId={`${ids}-label`}
        label="Works you have seen"
        beside={count !== null && <Badge variant="muted">{works(count)}</Badge>}
        help={`Each work whose thumbnail was in the window in the feed, or that the preview showed from there, in this browser. At most ${LIMIT.toLocaleString("en")}: past that, those seen longest ago are forgotten.`}
      >
        <Button
          variant="outline"
          size="sm"
          disabled={!count}
          onClick={() => setAsking(true)}
        >
          <Eraser />
          Forget what I have seen
        </Button>
      </FoundSettingsRow>
      {asking && (
        <ConfirmDialog
          title={
            count === 1
              ? "Forget the work you have seen?"
              : `Forget the ${works(count ?? 0)} you have seen?`
          }
          action="Forget them"
          icon={Eraser}
          variant="destructive"
          onCancel={() => setAsking(false)}
          onConfirm={forget}
        >
          The feed shows every work as new then, and your next visit counts as the
          first.
        </ConfirmDialog>
      )}
    </ToolGroup>
  );
}
