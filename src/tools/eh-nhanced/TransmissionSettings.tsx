import { Plug } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { browser } from "wxt/browser";
import { leaveFor, takeAddress } from "@/server/address";
import { Button } from "@/ui/button";
import { FieldReason } from "@/ui/field-reason";
import { FoundSettingsRow } from "@/ui/found-rows";
import { Input } from "@/ui/input";
import { Problem, Standing, type Tone } from "@/ui/standing";
import { ToolGroup } from "@/ui/tool-group";
import { useDrafts } from "@/ui/use-drafts";
import { useReach } from "@/ui/use-reach";
import { tw } from "@/ui/utils";
import { ask } from "./messages";
import { SentGalleries } from "./SentGalleries";
import {
  getTransmission,
  setTransmission,
  type Transmission,
  TRANSMISSION_DEFAULTS,
  watchTransmission,
} from "./settings";
import type { Say } from "./TagLists";

/** The face of what is typed as an address or a folder: the app's `MONO`. */
const MONO = tw`font-mono text-xs-plus`;

type Field = keyof Transmission;

const KEPT = { get: getTransmission, watch: watchTransmission };

/** What is said of an address that is not taken. */
const WORDS = {
  example: TRANSMISSION_DEFAULTS.url,
  credentials:
    "Give the user name and the password in their own fields, not in the address.",
};

/** What the extension's background script did not do, where it did not answer. */
const NO_ANSWER = "The extension's background script did not answer.";

/**
 * Transmission's settings, as the script's settings show them: where its RPC
 * is, who signs in to it and where it downloads, each kept on leaving its
 * field, as the script keeps them on `change`; the leave to reach its
 * address where Firefox has not given it; the test of the connection; and
 * how many galleries were sent there. The password is a password field, and is never written out.
 */
export function TransmissionSettings({ say }: { say: Say }) {
  const ids = useId();
  const { kept, drafts, setDrafts } = useDrafts(KEPT);
  const [refusal, setRefusal] = useState("");
  const [reach, askReach] = useReach(kept?.url);
  const [tested, setTested] = useState<{ tone: Tone; words: string } | null>(null);
  const [testing, setTesting] = useState(false);

  if (!kept || !drafts)
    return (
      <ToolGroup id="transmission" title="Transmission">
        <div className="px-5 py-4">
          <Standing tone="busy">Reading Transmission's settings…</Standing>
        </div>
      </ToolGroup>
    );

  /** What the fields hold, as they are kept; or why the address is refused. */
  function read(from: Transmission): { changes: Transmission } | { refusal: string } {
    const taken = takeAddress(from.url, TRANSMISSION_DEFAULTS.url, WORDS);
    if (!taken.ok) return { refusal: taken.reason };
    return {
      changes: {
        url: taken.url,
        username: from.username.trim(),
        password: from.password,
        downloadDir: from.downloadDir.trim(),
      },
    };
  }

  /** Keep what a field holds, as the script keeps it: trimmed, but for the password. */
  function keep(field: Field) {
    if (!kept || !drafts) return;
    let value: string;
    if (field === "url") {
      const taken = takeAddress(drafts.url, TRANSMISSION_DEFAULTS.url, WORDS);
      setRefusal(taken.ok ? "" : taken.reason);
      if (!taken.ok) return;
      value = taken.url;
    } else value = field === "password" ? drafts.password : drafts[field].trim();
    setDrafts({ ...drafts, [field]: value });
    if (value === kept[field]) return;
    setTested(null);
    setTransmission({ [field]: value }).catch(() =>
      say("danger", "The change could not be kept."),
    );
  }

  function onKey(field: Field) {
    return (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") keep(field);
    };
  }

  /**
   * Ask Transmission for its version through the background script, with the
   * fields as they stand. Leave to reach its address is asked first, from the
   * click itself, where it is not known to be given: Firefox asks the owner
   * only for a request that a click made, and nothing may be awaited before it.
   */
  function test() {
    if (!drafts) return;
    const typed = read(drafts);
    if ("refusal" in typed) {
      setRefusal(typed.refusal);
      return;
    }
    const { changes } = typed;
    const origins = leaveFor(changes.url);
    const given = reach.url === changes.url && reach.granted === true;
    const leave =
      origins && !given
        ? browser.permissions.request({ origins }).catch(() => false)
        : Promise.resolve(true);
    setRefusal("");
    setTested(null);
    setTesting(true);
    void leave
      .then(() => setTransmission(changes))
      .then(() => ask("testTransmission"))
      .then(
        (answer) =>
          setTested({ tone: answer.connected ? "ok" : "danger", words: answer.words }),
        () => setTested({ tone: "danger", words: NO_ANSWER }),
      )
      .finally(() => setTesting(false));
  }

  const field = (name: Field) => ({
    id: `${ids}-${name}`,
    value: drafts[name],
    onChange: (event: { target: { value: string } }) =>
      setDrafts({ ...drafts, [name]: event.target.value }),
    onBlur: () => keep(name),
    onKeyDown: onKey(name),
  });

  return (
    <ToolGroup
      id="transmission"
      title="Transmission"
      blurb="Where the ⤓ buttons send a gallery's torrent, from the site's lists, from a gallery's pop-up and from its torrents page: it is added there, and renamed to the gallery's title."
      saying={tested?.tone === "danger"}
    >
      {reach.granted === false && (
        <div className="space-y-3 px-5 py-4">
          <Problem tone="warn">
            Firefox does not let the extension reach Transmission at this address yet,
            so no torrent is sent there.
          </Problem>
          <Button size="sm" onClick={askReach}>
            Allow it
          </Button>
        </div>
      )}
      <FoundSettingsRow
        labelId={`${ids}-url-label`}
        htmlFor={`${ids}-url`}
        label="RPC address"
        help="Transmission's RPC: an http:// or https:// address. Left empty, it is Transmission's default."
        controlClassName="space-y-2"
      >
        <Input
          {...field("url")}
          type="text"
          placeholder={TRANSMISSION_DEFAULTS.url}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={refusal ? true : undefined}
          aria-describedby={refusal ? `${ids}-url-reason` : undefined}
          className={MONO}
        />
        <FieldReason id={`${ids}-url-reason`} size="sm">
          {refusal}
        </FieldReason>
      </FoundSettingsRow>
      <FoundSettingsRow
        labelId={`${ids}-username-label`}
        htmlFor={`${ids}-username`}
        label="User name"
      >
        <Input
          {...field("username")}
          type="text"
          placeholder="Only if authentication is enabled"
          spellCheck={false}
          autoComplete="off"
        />
      </FoundSettingsRow>
      <FoundSettingsRow
        labelId={`${ids}-password-label`}
        htmlFor={`${ids}-password`}
        label="Password"
        help="Kept unencrypted in the extension's storage, and left out of exports."
      >
        <Input
          {...field("password")}
          type="password"
          // A new one: what is kept is not the browser's to fill in.
          autoComplete="new-password"
          placeholder="Only if authentication is enabled"
        />
      </FoundSettingsRow>
      <FoundSettingsRow
        labelId={`${ids}-dir-label`}
        htmlFor={`${ids}-downloadDir`}
        label="Download folder"
        help="A folder on the machine Transmission runs on."
      >
        <Input
          {...field("downloadDir")}
          type="text"
          placeholder="Transmission default"
          spellCheck={false}
          autoComplete="off"
          className={MONO}
        />
      </FoundSettingsRow>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
        <div aria-live="polite" className="min-w-0 flex-1">
          {testing && <Standing tone="busy">Connecting…</Standing>}
          {tested && <Standing tone={tested.tone}>{tested.words}</Standing>}
        </div>
        <Button variant="outline" disabled={testing} onClick={test}>
          <Plug />
          Test connection
        </Button>
      </div>
      <SentGalleries say={say} />
    </ToolGroup>
  );
}
