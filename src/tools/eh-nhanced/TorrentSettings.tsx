import { Plug } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { browser } from "wxt/browser";
import { leaveFor, takeAddress } from "@/server/address";
import { Button } from "@/ui/button";
import { FieldReason } from "@/ui/field-reason";
import { FoundChoice, FoundSettingsRow } from "@/ui/found-rows";
import { Input } from "@/ui/input";
import { Problem, Standing, type Tone } from "@/ui/standing";
import { ToolGroup } from "@/ui/tool-group";
import { useDrafts } from "@/ui/use-drafts";
import { useReach } from "@/ui/use-reach";
import { tw } from "@/ui/utils";
import { ask } from "./messages";
import { SentGalleries } from "./SentGalleries";
import * as settings from "./settings";
import type { Say } from "./TagLists";
import { TORRENT_APPS, type TorrentApp } from "./torrent-apps";

/** The face of what is typed as an address or a folder: the app's `MONO`. */
const MONO = tw`font-mono text-xs-plus`;

/** What the extension's background script did not do, where it did not answer. */
const NO_ANSWER = "The extension's background script did not answer.";

/** A field of an application's settings, as its row shows it. */
type Field = {
  /** The setting it holds. */
  name: string;
  label: string;
  help?: string;
  placeholder: string;
  /**
   * What it holds, where that is more than a word: an address is checked, and
   * a password and a key are never written out. Each is kept trimmed, but for
   * a password.
   */
  kind?: "address" | "password" | "key" | "folder";
};

/** What the test of an application's connection said. */
type Tested = { tone: Tone; words: string };

/** An application's settings on the options page: where they are kept, and their fields. */
type AppSettings = {
  store: {
    get: () => Promise<Record<string, string>>;
    watch: (heard: (value: Record<string, string>) => void) => () => void;
  };
  set: (changes: Record<string, string>) => Promise<void>;
  /** The address where none is given. */
  address: string;
  /** What to do about a user name or a password in the address. */
  credentials: string;
  fields: readonly Field[];
};

const SETTINGS: Record<TorrentApp, AppSettings> = {
  transmission: {
    store: { get: settings.getTransmission, watch: settings.watchTransmission },
    set: settings.setTransmission,
    address: settings.TRANSMISSION_DEFAULTS.url,
    credentials:
      "Give the user name and the password in their own fields, not in the address.",
    fields: [
      {
        name: "url",
        label: "RPC address",
        help: "Transmission's RPC: an http:// or https:// address. Left empty, it is Transmission's default.",
        placeholder: settings.TRANSMISSION_DEFAULTS.url,
        kind: "address",
      },
      {
        name: "username",
        label: "User name",
        placeholder: "Only if authentication is enabled",
      },
      {
        name: "password",
        label: "Password",
        help: "Kept unencrypted in the extension's storage, and left out of exports.",
        placeholder: "Only if authentication is enabled",
        kind: "password",
      },
      {
        name: "downloadDir",
        label: "Download folder",
        help: "A folder on the machine Transmission runs on.",
        placeholder: "Transmission default",
        kind: "folder",
      },
    ],
  },
  qbittorrent: {
    store: { get: settings.getQbittorrent, watch: settings.watchQbittorrent },
    set: settings.setQbittorrent,
    address: settings.QBITTORRENT_DEFAULTS.url,
    credentials:
      "Leave the user name and the password out of the address: qBittorrent's API key signs in.",
    fields: [
      {
        name: "url",
        label: "Address",
        help: "qBittorrent's own WebUI: an http:// or https:// address. Left empty, it is qBittorrent's default.",
        placeholder: settings.QBITTORRENT_DEFAULTS.url,
        kind: "address",
      },
      {
        name: "apiKey",
        label: "API key",
        help: "In qBittorrent 5.2 or newer, under Tools, Options, WebUI, API Key: generate one there and copy it. It is used in place of the user name and password, which qBittorrent does not take from an extension. Kept unencrypted in the extension's storage, and left out of exports.",
        placeholder: "qbt_…",
        kind: "key",
      },
      {
        name: "downloadDir",
        label: "Download folder",
        help: "A folder on the machine qBittorrent runs on.",
        placeholder: "qBittorrent default",
        kind: "folder",
      },
    ],
  },
};

/**
 * Where a gallery's torrent is sent: the application, of which the owner
 * chooses one, and below it that one's settings, each kept on leaving its
 * field, as the user script keeps Transmission's on `change`; the leave to
 * reach its address where Firefox has not given it; the test of the
 * connection; and how many galleries were sent. Each application has settings
 * of its own, which stay as they are while the other one is chosen.
 */
export function TorrentSettings({
  app,
  onApp,
  say,
}: {
  app: TorrentApp;
  onApp: (app: TorrentApp) => void;
  say: Say;
}) {
  const [said, setSaid] = useState<(Tested & { app: TorrentApp }) | null>(null);
  // A test may end once the other application was chosen, which it is not about.
  const tested = said?.app === app ? said : null;
  return (
    <ToolGroup
      id="torrents"
      title="Sending torrents"
      blurb="Where the ⤓ buttons send a gallery's torrent, from the site's lists, from a gallery's pop-up and from its torrents page: it is added there, and renamed to the gallery's title."
      saying={tested?.tone === "danger"}
    >
      <FoundChoice
        label="Torrent application"
        help="Which one you use. The settings of the other are kept."
        items={TORRENT_APPS}
        chosen={app}
        onChange={(chosen) => {
          setSaid(null);
          onApp(chosen);
        }}
      />
      {/* One of its own for each application: nothing typed or said of one is the other's. */}
      <AppFields
        key={app}
        app={app}
        of={SETTINGS[app]}
        tested={tested}
        onTested={(now) => setSaid(now && { ...now, app })}
        say={say}
      />
      <SentGalleries say={say} />
    </ToolGroup>
  );
}

/** The rows of one application's settings, and the test of its connection. */
function AppFields({
  app,
  of: { store, set, address, credentials, fields },
  tested,
  onTested,
  say,
}: {
  app: TorrentApp;
  of: AppSettings;
  tested: Tested | null;
  onTested: (tested: Tested | null) => void;
  say: Say;
}) {
  const ids = useId();
  const appName = TORRENT_APPS[app];
  const { kept, drafts, setDrafts } = useDrafts(store);
  const [refusal, setRefusal] = useState("");
  const [reach, askReach] = useReach(kept?.url);
  const [testing, setTesting] = useState(false);

  if (!kept || !drafts)
    return (
      <div className="px-5 py-4">
        <Standing tone="busy">Reading {appName}'s settings…</Standing>
      </div>
    );

  /** What a field holds, as it is kept; or why an address is refused. */
  function read({ name, kind }: Field): { value: string } | { refusal: string } {
    const typed = drafts?.[name] ?? "";
    if (kind !== "address")
      return { value: kind === "password" ? typed : typed.trim() };
    const taken = takeAddress(typed, address, { example: address, credentials });
    return taken.ok ? { value: taken.url } : { refusal: taken.reason };
  }

  /** Keep what a field holds, and forget what a test said of what it held before. */
  function keep(field: Field) {
    const typed = read(field);
    if (field.kind === "address") setRefusal("refusal" in typed ? typed.refusal : "");
    if ("refusal" in typed) return;
    const { value } = typed;
    setDrafts((now) => now && { ...now, [field.name]: value });
    if (value === kept?.[field.name]) return;
    onTested(null);
    set({ [field.name]: value }).catch(() =>
      say("danger", "The change could not be kept."),
    );
  }

  /**
   * Ask the application for its version through the background script, with the
   * fields as they stand. Leave to reach its address is asked first, from the
   * click itself, where it is not known to be given: Firefox asks the owner
   * only for a request that a click made, and nothing may be awaited before it.
   */
  function test() {
    const changes: Record<string, string> = {};
    for (const field of fields) {
      const typed = read(field);
      if ("refusal" in typed) {
        setRefusal(typed.refusal);
        return;
      }
      changes[field.name] = typed.value;
    }
    const url = changes.url ?? address;
    const origins = leaveFor(url);
    const given = reach.url === url && reach.granted === true;
    const leave =
      origins && !given
        ? browser.permissions.request({ origins }).catch(() => false)
        : Promise.resolve(true);
    setRefusal("");
    onTested(null);
    setTesting(true);
    void leave
      .then(() => set(changes))
      .then(() => ask("testTorrentApp", { app }))
      .then(
        (answer) =>
          onTested({ tone: answer.connected ? "ok" : "danger", words: answer.words }),
        () => onTested({ tone: "danger", words: NO_ANSWER }),
      )
      .finally(() => setTesting(false));
  }

  return (
    <>
      {reach.granted === false && (
        <div className="space-y-3 px-5 py-4">
          <Problem tone="warn">
            Firefox does not let the extension reach {appName} at this address yet, so
            no torrent is sent there.
          </Problem>
          <Button size="sm" onClick={askReach}>
            Allow it
          </Button>
        </div>
      )}
      {fields.map((field) => {
        const { name, label, help, placeholder, kind } = field;
        const id = `${ids}-${name}`;
        const refused = kind === "address" && !!refusal;
        const secret = kind === "password" || kind === "key";
        return (
          <FoundSettingsRow
            key={name}
            labelId={`${id}-label`}
            htmlFor={id}
            label={label}
            help={help}
            controlClassName="space-y-2"
          >
            <Input
              id={id}
              value={drafts[name] ?? ""}
              onChange={(event) => setDrafts({ ...drafts, [name]: event.target.value })}
              onBlur={() => keep(field)}
              onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                if (event.key === "Enter") keep(field);
              }}
              type={secret ? "password" : "text"}
              // A new one: what is kept is not the browser's to fill in.
              autoComplete={secret ? "new-password" : "off"}
              placeholder={placeholder}
              spellCheck={false}
              aria-invalid={refused ? true : undefined}
              aria-describedby={refused ? `${id}-reason` : undefined}
              className={kind === "address" || kind === "folder" ? MONO : undefined}
            />
            {kind === "address" && (
              <FieldReason id={`${id}-reason`} size="sm">
                {refusal}
              </FieldReason>
            )}
          </FoundSettingsRow>
        );
      })}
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
    </>
  );
}
