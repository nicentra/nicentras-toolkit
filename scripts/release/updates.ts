// The update manifest of a release: the file Firefox asks for at the
// extension's `update_url` to learn whether there is a newer version, and
// where its signed build is. Its shape is Mozilla's:
// https://extensionworkshop.com/documentation/manage/updating-your-extension/

/** What a release is asked `update_url` for, in GitHub's words for "the newest release's file". */
const NEWEST = /^\/([^/]+)\/([^/]+)\/releases\/latest\/download\/[^/]+$/;

/** The part of the built extension's `manifest.json` that a release goes by. */
export interface BuiltManifest {
  version?: string;
  browser_specific_settings?: {
    gecko?: { id?: string; update_url?: string; strict_min_version?: string };
  };
}

export interface UpdateManifest {
  addons: Record<
    string,
    {
      updates: {
        version: string;
        update_link: string;
        update_hash: string;
        applications?: { gecko: { strict_min_version: string } };
      }[];
    }
  >;
}

/** The name the signed build of a version has among a release's files. */
export function signedName(version: string) {
  return `nicentras-toolkit-${version}.xpi`;
}

/**
 * Where the signed build of the manifest's version is: a file of the release
 * tagged `v<version>`, in the repository whose newest release the extension
 * asks for its updates. So the two addresses cannot come apart: an installed
 * extension is sent to the releases it looks in.
 */
export function signedLink(manifest: BuiltManifest) {
  const { version } = manifest;
  const asked = manifest.browser_specific_settings?.gecko?.update_url;
  if (!version) throw new Error("The built manifest names no version.");
  if (!asked) {
    throw new Error("The built manifest names no update_url: nothing would ask.");
  }
  const address = new URL(asked);
  const found = NEWEST.exec(address.pathname);
  if (address.protocol !== "https:" || address.host !== "github.com" || !found) {
    throw new Error(
      `The update_url is not the file of a repository's newest release on GitHub: ${asked}`,
    );
  }
  const [, owner, repository] = found;
  return `https://github.com/${owner}/${repository}/releases/download/v${version}/${signedName(version)}`;
}

/**
 * The update manifest that offers the manifest's version, signed, to whoever
 * has an older one. `sha256` is the signed build's digest, in hex: Firefox
 * refuses a download that is not that file.
 */
export function updateManifest(
  manifest: BuiltManifest,
  sha256: string,
): UpdateManifest {
  const gecko = manifest.browser_specific_settings?.gecko;
  if (!gecko?.id) throw new Error("The built manifest names no id for Firefox.");
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error("The signed build's digest is not a SHA-256 in hex.");
  }
  const update_link = signedLink(manifest);
  const version = manifest.version as string;
  const least = gecko.strict_min_version;
  return {
    addons: {
      [gecko.id]: {
        updates: [
          {
            version,
            update_link,
            update_hash: `sha256:${sha256}`,
            // A Firefox too old for this version is not offered it.
            ...(least
              ? { applications: { gecko: { strict_min_version: least } } }
              : {}),
          },
        ],
      },
    },
  };
}
