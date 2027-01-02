import { Eraser } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { LIMIT } from "@/kept/record";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { FoundSettingsRow } from "@/ui/found-rows";
import { SENT } from "./sent";
import type { Say } from "./TagLists";

/** A count of galleries, in words: "1 gallery", "1,234 galleries". */
const galleries = (count: number) =>
  `${count.toLocaleString("en")} ${count === 1 ? "gallery" : "galleries"}`;

/** How many galleries were sent, as it stands now, and as it changes. Null until read. */
function useSentCount(): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let gone = false;
    let asked = 0;
    const look = () => {
      const now = (asked += 1);
      SENT.count().then(
        (counted) => {
          if (!gone && now === asked) setCount(counted);
        },
        () => undefined,
      );
    };
    look();
    const stop = SENT.watch(look);
    return () => {
      gone = true;
      stop();
    };
  }, []);
  return count;
}

/**
 * The row of what was sent from here (#105): how many galleries it
 * remembers, what for, and a button that forgets them all, after a question.
 */
export function SentGalleries({ say }: { say: Say }) {
  const ids = useId();
  const count = useSentCount();
  const [asking, setAsking] = useState(false);

  const forget = () => {
    setAsking(false);
    SENT.forget().catch(() => say("danger", "The galleries could not be forgotten."));
  };

  return (
    <>
      <FoundSettingsRow
        labelId={`${ids}-label`}
        label="Galleries you sent"
        beside={count !== null && <Badge variant="muted">{galleries(count)}</Badge>}
        help={`Marked "Sent" in the site's lists and on their own pages. At most ${LIMIT.toLocaleString("en")}: past that, those sent longest ago are forgotten.`}
      >
        <Button
          variant="outline"
          size="sm"
          disabled={!count}
          onClick={() => setAsking(true)}
        >
          <Eraser />
          Forget them
        </Button>
      </FoundSettingsRow>
      {asking && (
        <ConfirmDialog
          title={
            count === 1
              ? "Forget the gallery you sent?"
              : `Forget the ${galleries(count ?? 0)} you sent?`
          }
          action="Forget them"
          icon={Eraser}
          variant="destructive"
          onCancel={() => setAsking(false)}
          onConfirm={forget}
        >
          Their marks go. The torrents stay where you sent them.
        </ConfirmDialog>
      )}
    </>
  );
}
