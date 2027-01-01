import { Eraser } from "lucide-react";
import { useId, useState } from "react";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { FoundSettingsRow } from "@/ui/found-rows";
import { ToolGroup } from "@/ui/tool-group";
import { useKeptValue } from "@/ui/use-kept-value";
import { ANSWERS, forgetAnswers } from "./answers";
import { ask } from "./messages";

/** A count of answers, in words: "1 answer", "12 answers". */
const answers = (count: number) =>
  `${count.toLocaleString("en")} ${count === 1 ? "answer" : "answers"}`;

/**
 * What the owner answered to "Maybe this one?" in the popup: how many answers
 * there are, and a button that forgets them all, after a question. One alone
 * is taken back in the popup, over its page.
 */
export function YourAnswers({ onFailed }: { onFailed: (words: string) => void }) {
  const ids = useId();
  const kept = useKeptValue(ANSWERS);
  const [asking, setAsking] = useState(false);
  const count = kept ? Object.keys(kept).length : null;

  const forget = () => {
    setAsking(false);
    forgetAnswers()
      .then(() => ask("remark"))
      .catch(() => onFailed("The answers could not be forgotten."));
  };

  return (
    <ToolGroup
      id="answers"
      title="Your answers"
      blurb="hanime.tv and hstream.moe name a series by its title alone. Where that is not quite Shoko's, the popup asks “Maybe this one?”, and every episode of the series there goes by your answer."
    >
      <FoundSettingsRow
        labelId={`${ids}-label`}
        label="Series you answered for"
        beside={count !== null && <Badge variant="muted">{answers(count)}</Badge>}
        help="One of them is taken back in the popup, over a page of its series."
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
            count === 1 ? "Forget your answer?" : `Forget your ${answers(count ?? 0)}?`
          }
          action="Forget them"
          icon={Eraser}
          variant="destructive"
          onCancel={() => setAsking(false)}
          onConfirm={forget}
        >
          The popup asks again over the pages they were about.
        </ConfirmDialog>
      )}
    </ToolGroup>
  );
}
