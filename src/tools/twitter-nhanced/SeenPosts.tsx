import { Eraser } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { FoundSettingsRow } from "@/ui/found-rows";
import { ToolGroup } from "@/ui/tool-group";
import { countSeen, forgetSeen, LIMIT, watchEverySeen } from "./seen";

/** A count of posts, in words: "1 post", "1,234 posts". */
const posts = (count: number) =>
  `${count.toLocaleString("en")} ${count === 1 ? "post" : "posts"}`;

/**
 * How many posts the tool remembers, as it stands now, and again whenever a
 * tab of Twitter writes some down or they are forgotten. Null until read.
 */
function useSeenCount(): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let gone = false;
    let asked = 0;
    const look = () => {
      const now = (asked += 1);
      countSeen().then(
        (counted) => {
          if (!gone && now === asked) setCount(counted);
        },
        () => undefined,
      );
    };
    look();
    const stop = watchEverySeen(look);
    return () => {
      gone = true;
      stop();
    };
  }, []);
  return count;
}

/**
 * The group of what the tool remembers of Twitter (#81): how many posts it
 * saw liked or retweeted, what that is for, and a button that forgets them
 * all, after a question. There is nothing to switch: the tool writes down
 * only what its page reads of Twitter anyway.
 */
export function SeenPosts({ onFailed }: { onFailed: (words: string) => void }) {
  const ids = useId();
  const count = useSeenCount();
  const [asking, setAsking] = useState(false);

  const forget = () => {
    setAsking(false);
    forgetSeen().catch(() => onFailed("The posts could not be forgotten."));
  };

  return (
    <ToolGroup
      id="seen-posts"
      title="Posts it remembers"
      blurb="Each post that Twitter nHanced saw liked or retweeted, in a tab of Twitter in this browser, and when. A post liked elsewhere, as on the phone, and never seen here is not among them."
    >
      <FoundSettingsRow
        labelId={`${ids}-label`}
        label="Posts seen liked or retweeted"
        beside={count !== null && <Badge variant="muted">{posts(count)}</Badge>}
        help={`So that Danbooru nHanced's preview can show them. At most ${LIMIT.toLocaleString("en")}: past that, those seen longest ago are forgotten.`}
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
              ? "Forget the post it remembers?"
              : `Forget the ${posts(count ?? 0)} it remembers?`
          }
          action="Forget them"
          icon={Eraser}
          variant="destructive"
          onCancel={() => setAsking(false)}
          onConfirm={forget}
        >
          Danbooru nHanced's preview shows them as not seen until Twitter nHanced sees
          them on Twitter again.
        </ConfirmDialog>
      )}
    </ToolGroup>
  );
}
