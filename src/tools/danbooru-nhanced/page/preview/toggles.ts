// The filter bar's two toggles of the preview, as the user script draws them:
// whether the preview opens on hovering, and whether its videos play with
// sound. Each shows its setting as it is kept; a change made anywhere (M in
// the preview, the options page, another tab) reaches it through `watch`,
// and the caller draws it again (`render`).
import { Eye, EyeOff, type IconNode, Volume2, VolumeX } from "lucide";
import type { Settings } from "../../settings";
import { h, icon } from "../h";

type Flag = "hoverPreview" | "sound";

export type Toggles = {
  preview: HTMLButtonElement;
  sound: HTMLButtonElement;
  /** Show the settings as they are now. */
  render(): void;
};

export function createToggles({
  kept,
  keep,
}: {
  /** The settings as they are now, which the caller keeps current. */
  kept: Pick<Settings, Flag>;
  /** Keep a toggle's change. */
  keep: (values: Partial<Pick<Settings, Flag>>) => void;
}): Toggles {
  const pill = ({
    flag,
    on,
    off,
    onLabel,
    offLabel,
    title,
  }: {
    flag: Flag;
    on: IconNode;
    off: IconNode;
    onLabel: string;
    offLabel: string;
    title: string;
  }) => {
    const button = h("button", {
      type: "button",
      class: "dbx-pill dbx-toggle",
      title,
      on: {
        click: () => {
          keep({ [flag]: !kept[flag] });
          render();
        },
      },
    });
    const render = () => {
      const shown = kept[flag];
      button.setAttribute("aria-pressed", String(shown));
      button.replaceChildren(icon(shown ? on : off), shown ? onLabel : offLabel);
    };
    render();
    return { button, render };
  };

  const preview = pill({
    flag: "hoverPreview",
    on: Eye,
    off: EyeOff,
    onLabel: "Preview",
    offLabel: "Preview off",
    title: "Open the preview when hovering over a thumbnail",
  });
  const sound = pill({
    flag: "sound",
    on: Volume2,
    off: VolumeX,
    onLabel: "Sound",
    offLabel: "Muted",
    title: "Play videos in the preview with sound (M in the preview)",
  });
  return {
    preview: preview.button,
    sound: sound.button,
    render() {
      preview.render();
      sound.render();
    },
  };
}
