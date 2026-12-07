# Nicentra's Toolkit

A Firefox extension that holds my own browser tools. Each tool has a section of its own on the options page and a block of its own in the popup that the toolbar button opens.

It is built with [WXT](https://wxt.dev), React and TypeScript, for Firefox only (Manifest V3, Firefox 142 or newer).

Its pages look like a page of Media Toolkit, and are built the same way: Tailwind 4, the app's theme, Geist, [lucide](https://lucide.dev)'s icons and the app's [shadcn/ui](https://ui.shadcn.com) primitives on [Base UI](https://base-ui.com). The theme, the primitives and the blocks every tool's part is built from are in `src/ui`; each tool is a folder of its own in `src/tools`; `src/entrypoints` has the popup, the options page and the background script, which only list the tools' parts.

## Media Toolkit

The first tool sends the browser's session of a site to [Media Toolkit](https://github.com/nicentra/media-toolkit), the app on this machine that downloads with yt-dlp, so that the app can download what needs an account without a cookie file exported by hand. A session is the site's cookies, the browser's user agent and, for a site the app asks it for, values of the page's local storage.

- **Connect.** On the app's Settings page, make a token for the browser extension. Open the extension's options (the popup's "Options"), paste the app's address and the token, and click "Connect". Only an address on this machine is taken.
- **Send.** "Send sessions", in the popup or on the options page, sends every site the app wants, and says of each what came of it. A site the app can use but does not want yet, or one it does not list, is sent by itself from the options page.
- **Check.** A site the app can ask, and has a session of, has a "Check" button on the options page: the app asks the site who is signed in with the session it keeps. The site's row then says the answer and when it was asked, and keeps saying it until the site is checked or sent again. A sending checks each site it sends where the app can, and that answer is kept the same way.
- **Leave to read a site** is asked for each site, the first time it is sent from the options page; Firefox asks you then. The popup cannot ask: it says which sites still need it.
- Where the app wants a value of the site's page (OnlyFans' `bcTokenSha`), the extension reads it from a tab of the site that is open and loaded, in the same container as its session. A tab that Firefox has unloaded is left as it is, and not woken. Where no open tab gives the value, the extension opens the site in a background tab of its own, in that container, reads the value once the page has it, and closes the tab again, after at most 15 seconds. Where the page has no such value, sign in there and send again; where it could not be read, open the site in a tab and send again. The site's row on the options page says what its last sending missed until the site is sent again with nothing missing.
- **Containers.** A site signed in to in a container tab is read from that container. Where it has cookies in more than one (no container and a container, or two containers), its row on the options page says which it is read from and lets you choose another; until you do, it is read from no container where that has cookies, else from the first container. A private window is never read. To name the containers, the extension needs the permission for them, which Firefox does not show at install and which keeps container tabs turned on.
- Nothing is sent or checked by itself: only a click sends, and only to this machine. A check is a request to the site with your session, which some sites count. The extension keeps the token and never a session.
- A sending goes on when the popup closes, however long the app takes to check a session. Where Firefox was closed in the middle of one, the popup and the options page say that the last sending did not finish.

## Set-up

A machine needs [pnpm](https://pnpm.io) and Firefox. The install downloads the Node that `package.json` names.

```bash
pnpm install
```

## Commands

Every command is a script in `package.json`, run as `pnpm run <script>`.

| Task                                                                                   | Command                  |
| -------------------------------------------------------------------------------------- | ------------------------ |
| Development: a Firefox of its own with the extension loaded, updated as files change   | `pnpm run dev`           |
| Build the extension into `.output/firefox-mv3`                                         | `pnpm run build`         |
| Pack the build, and its sources, into zip files in `.output`                           | `pnpm run zip`           |
| Have Mozilla sign the build (a release does it; needs the credentials, see "Releases") | `pnpm run sign`          |
| Name the signed build and write the update manifest of a release                       | `pnpm run release:files` |
| Lint and check the formatting (Biome)                                                  | `pnpm run lint`          |
| Format, and apply the safe fixes                                                       | `pnpm run fmt`           |
| TypeScript types                                                                       | `pnpm run typecheck`     |
| Unit tests (`pnpm run test:watch` keeps them running)                                  | `pnpm run test`          |
| Build, then the browser tests in a headless Firefox                                    | `pnpm run test:e2e`      |
| Lint the built extension as Mozilla's add-on site does (web-ext; see below)            | `pnpm run lint:ext`      |
| Lint, types and unit tests                                                             | `pnpm run check`         |
| All of the above                                                                       | `pnpm run test:all`      |

## Trying it in Firefox

- `pnpm run dev` opens a separate Firefox with an empty profile and the extension in it. An edit reaches an open page of the extension without a reload.
- In your own Firefox: `pnpm run build`, then open `about:debugging`, choose "This Firefox" and "Load Temporary Add-on…", and pick `.output/firefox-mv3/manifest.json`. A temporary add-on is gone when Firefox restarts. A release Firefox keeps only add-ons that Mozilla signed, which is what a release has (see "Releases").

## web-ext's lint

`pnpm run lint:ext` lints the built extension with web-ext, as Mozilla's add-on site does when it signs one that its owner hands out (`--self-hosted`). It fails on any error, and on any warning that is not on the list of known ones in `scripts/lint-ext/known-warnings.ts`, each of which says whose code it is and why it is there. It prints the known warnings it let through, one line each.

There is no known warning today. Up to 0.2.1 there was one, found twice in the chunk of code the pages share: `UNSAFE_VAR_ASSIGNMENT`, "Unsafe assignment to innerHTML", in React DOM's own code (`setProp` and `setPropOnCustomElement` in `react-dom/cjs/react-dom-client.production.js`), where a component's `dangerouslySetInnerHTML` is written into its element. The extension writes no HTML from a string, so `patches/react-dom.patch`, which pnpm applies as it installs React DOM (`patchedDependencies` of `pnpm-workspace.yaml`), has React DOM throw there instead, and the build holds no assignment to innerHTML. The sources sent to Mozilla with a build carry the patch, so the build made from them is the same.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request: lint, types, unit tests, the build, the browser tests in Firefox and web-ext's lint. When a pull request is merged, the same runs on `main`, and the build that passed is kept as an artifact of that run, named after its version and commit. The artifact is the extension's folder: unpacked, Firefox loads it as above.

## Releases

A release is a tag `vX.Y.Z` and a GitHub Release with the extension attached. The tag `latest` moves with every release and is always where the newest `vX.Y.Z` is.

| File of a release                     | What it is                                                                |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `nicentras-toolkit-X.Y.Z.xpi`         | The build, signed by Mozilla: the one a release Firefox installs for good |
| `updates.json`                        | The update manifest: what an installed extension asks to find a newer one |
| `nicentras-toolkit-X.Y.Z-firefox.zip` | The build as it was sent to be signed                                     |
| `nicentras-toolkit-X.Y.Z-sources.zip` | The sources it was built from, as Mozilla was sent them                   |

**Installing it.** The extension is in no store. Download the `.xpi` of the newest release, open "Add-ons and themes" in Firefox (`about:addons`), and choose "Install Add-on From File…" from the cog's menu. That is done once: from then on Firefox asks about once a day whether there is a newer release and installs it by itself ("Check for Updates" in the same menu asks at once). It asks GitHub for the newest release's `updates.json`, which only answers while the repository's releases can be read by anyone.

**Signing.** Mozilla signs the build as an add-on that its owner hands out ("unlisted"): it is validated by a machine, shown in no store, and may be reviewed by hand later. The release's run sends it with the credentials of the owner's account there, which are the repository's Actions secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` (made at <https://addons.mozilla.org/developers/addon/api/key/>). Mozilla signs a version once.

The version and `CHANGELOG.md` are never edited by hand. `.github/workflows/release-please.yml` works both out from the commits on `main`: after every merge it updates one open pull request, `chore(main): release X.Y.Z`, and merging that one makes the release. A `fix` bumps the patch version and a `feat` the minor; any other change waits for the next of those. The version stays below 1.0 until the core features are in, and until then a breaking change bumps the minor version too.

## Firefox for an agent

`.mcp.json` gives Claude Code Mozilla's [Firefox MCP server](https://github.com/mozilla/firefox-mcp), installed with the project's other dependencies. It starts a headless Firefox with an empty profile, never your own, and can install the built extension there, open its pages, click, read the console and take screenshots.
