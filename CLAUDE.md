# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Nicentra's Toolkit is a Firefox extension that holds the owner's own browser tools: one extension that tools are added to over time, among them what used to be user scripts. It is for Firefox only, on Manifest V3.

It holds one tool so far, **Media Toolkit**: it sends the browser's session of a site (its cookies, the browser's user agent and named values of the page's local storage) to [Media Toolkit](https://github.com/nicentra/media-toolkit), the owner's app on the same machine that downloads with yt-dlp, so that the app can download what needs an account. See "Media Toolkit" below.

## Commands

**Every command is a script in `package.json`, run as `pnpm run <script>`** from the repository root. A task that has no script yet gets one first, there and in the table of `README.md`. Only version control (`git`, `gh`) is outside this. Write `pnpm run <script>` in full, never `pnpm <script>`.

| Task                                                                          | Command                                                                          |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Development: a Firefox of its own with the extension, updated as files change | `pnpm run dev`                                                                   |
| Build into `.output/firefox-mv3`                                              | `pnpm run build`                                                                 |
| Lint and formatting (Biome), and writing the fixes                            | `pnpm run lint`, `pnpm run fmt`                                                  |
| TypeScript types                                                              | `pnpm run typecheck`                                                             |
| Unit tests, or one file, or one test                                          | `pnpm run test`, `pnpm run test src/entrypoints/popup/App.test.tsx`, `-t "name"` |
| Build, then the browser tests in a headless Firefox (`E2E_HEADED=1` shows it) | `pnpm run test:e2e`                                                              |
| Lint the built extension as Mozilla's add-on site does, known warnings aside  | `pnpm run lint:ext`                                                              |
| Lint, types and unit tests                                                    | `pnpm run check`                                                                 |
| The same plus the browser tests and the built extension's lint                | `pnpm run test:all`                                                              |
| Pack the build and its sources into zip files                                 | `pnpm run zip`                                                                   |

- `package.json` names the pnpm and the Node the project runs on; the install downloads that Node, and it runs every script.
- pnpm runs a dependency's install script only when `allowBuilds` in `pnpm-workspace.yaml` allows it.
- Whatever starts a Firefox here starts one of its own, with an empty profile. Nothing uses the owner's profile, and nothing should.

## Layout

- `wxt.config.ts`: the build and the manifest. WXT writes `manifest.json` from it and from the files in `src/entrypoints/`; no manifest is written by hand. A key that is there for a tool says which in a comment.
- `src/entrypoints/`: one file or folder for each part of the extension: `background.ts`, `popup/`, `options/`. They are thin: each lists the tools' parts and holds nothing of a tool. A content script for one site is a file there that names its site in its own `matches` and imports the rest from its tool's folder.
- `src/tools/<tool>/`: everything of one tool (`media-toolkit/` today). See "Tools".
- `src/ui/`: what every page of the extension shares: the theme (`theme.css`), the primitives (`button.tsx`, …) and what every tool's part is built from (`page-header.tsx`, `tool-section.tsx`, `standing.tsx`). See "UI".
- `src/test/`: what the unit tests share (see "Tests").
- `public/`: files copied into the extension as they are (the icon). It is at the root, not in `src/`.
- `tests/e2e/`: the browser tests, `firefox.ts`, which starts the Firefox they run in, `stand-ins.ts`, the servers on this machine that stand in for what the extension talks to, and `pages.ts`, what the tests do on the extension's pages.
- `scripts/`: the repository's own scripts, TypeScript that Node runs as it is. `scripts/lint-ext/` is `pnpm run lint:ext` (see "web-ext's lint" below).
- `.github/workflows/ci.yml`: what a pull request has to pass, and the build kept when one is merged.
- `.github/workflows/release-please.yml`, with `release-please-config.json` and `.release-please-manifest.json`: the releases (see "Releases"). `CHANGELOG.md` is written by it.

## Tools

Each tool is a part of its own, in the code and in what the owner sees. The next one follows what Media Toolkit does; there is no registry of tools.

- **Its folder**, `src/tools/<tool>/`, holds all of it: its rules, its background part, its pages' parts, its tests. Nothing of one tool is in another's folder or in an entrypoint.
- **Its section of the options page**, a component the tool exports (`MediaToolkitOptions` of `Options.tsx`), which `entrypoints/options/App.tsx` lists. It is a `ToolSection` of `src/ui/tool-section.tsx`, with the tool's name as its heading and its parts as `ToolPart`s.
- **Its block of the popup**, likewise (`MediaToolkitPopup` of `Popup.tsx`, listed by `entrypoints/popup/App.tsx`), a `ToolSection` that is `compact`.
- **What its parts show** is the tool's own (Media Toolkit's `words.ts` and `tones.ts`); how a standing, a problem and a result look is `src/ui`'s.
- **Its background part**, a `listen()` that `entrypoints/background.ts` calls. Its pages ask it through `runtime.sendMessage` with messages that name the tool (`tool: "media-toolkit"`), so that each tool's listener answers its own and leaves the others' alone (`messages.ts`). A listener answers the extension's own pages only, never a content script in a web page.
- **What it keeps**, in `browser.storage.local`, under keys that start with its name (`local:mediaToolkit.…`, `settings.ts`).

## Media Toolkit

The extension's side of a contract with the app, written down in nicentra/media-toolkit#387 ("protocol 1"): four routes under `/api/extension/` (`hello`, `sites`, `PUT sessions/{site}`, `POST sessions/{site}/check`), each with the pairing token as `Authorization: Bearer …`. The paths, the fields and the status codes are the contract's; change them there first.

- **The address and the token** are given on the options page and kept in `browser.storage.local`. Only an address on this machine is taken (`address.ts`: `http://` on `127.0.0.1`, `localhost` or `[::1]`, any port): a session must not cross a network in the clear, and these are the hosts of `host_permissions`, with which Firefox hands the app's answers to the extension without CORS. The token is the one secret the extension keeps; the options page shows it as a password field.
- **The background script reads and sends** (`send.ts`). The pages ask it (`messages.ts`), so that a session never passes through a page, and a sending goes on when the popup closes. It asks `hello` first, then `sites`, then sends each wanted site, one request each, and asks the app to check the session where the app can (`checks`). What came of it is kept for the popup (`lastSent`), without anything of the session.
- **Checking a session** (`check` of `send.ts`): "Check" in a site's row, for a site the app can ask (`checks`) and has a session of (`saved`), has the app ask the site who is signed in, through the background script. It reads nothing of the browser and sends no session. Nothing checks by itself: a check is a request to the site with the owner's session, which some sites count.
- **Each site's last answer is kept** (`answers` of `settings.ts`), by site: when it was asked, `signedIn`, the account's handle and the app's `detail`, and nothing of the session. The row shows it whenever the options page is opened. An answer is about the session it was asked of: a sending replaces the answer of each site it sent with that sending's check, or clears it where nothing was checked; a site that was not sent keeps its answer. A check that the app refused (409), or that could not reach the app, keeps nothing and leaves the answer there was. The writes go one after the other, so that two checks at once lose neither answer.
- **What a site's last sending missed of its page is kept** likewise (`missed` of `settings.ts`), by site: the names of the values, how the page was read, the container, and the app's `saved` of the session it took then; nothing of a value. The site's row says it under "Last session", in the sending's words, while the app lists that same `saved` for the site, so that it is not said of a session the app got from elsewhere since, nor where the app keeps none. A sending of the site replaces it, or takes it away where nothing is missing; a site that was not sent, or whose sending the app refused, keeps it.
- **A sending and a check keep the background script awake** (#7). The background script is an event page, which Firefox stops once it has been idle for `extensions.background.idle.timeout` (30 seconds by default). Firefox counts as busy a call of the extension API that it answers in its own process; a `fetch` under way, and a page waiting for the answer to its message, do not count. That is in Firefox 161's own code (`ext-backgroundPage.js` and `ExtensionParent.sys.mjs` in its `omni.ja`), and it was measured in the browser tests' Firefox, with a check the app answered after 9 seconds against an idle time of 3, and after 45 against the default of 30: from the options page and from a popup that was closed alike, Firefox stopped the script at the idle time, the check's connection was dropped, nothing was kept as sent and the page said nothing. So while a sending is under way, or a check asked for by a click, `send.ts` calls `runtime.getPlatformInfo` every second (`AWAKE_EVERY`), which only Firefox's own process answers, and stops once nothing is waited for any more (`keptAwake`).
- **A sending is written down as begun** (`begun` of `settings.ts`: when, and which sites; nothing of a session) before anything is sent, and taken away once it is through. One that the browser cuts off all the same, by quitting or crashing, is left. The options page and the popup ask the background (`unfinished`) and say "The last sending did not finish" where no sending is under way in the background script's memory. `lastSent` stays the last sending that went through.
- **A site's session** (`session.ts`): the cookies of the site and the hosts below it from the cookie store it is read from (below), unpartitioned or in the partition of their own site, with `firstPartyDomain: null` so that first-party isolation hides none; `navigator.userAgent`; and the values of the page's local storage that the app names (`storage` of `sites`), read from the site's page in that same store (below). A tab of another store is never read: it would be another account's page. A site without cookies in any store is not signed in to: nothing is sent.
- **Reading the page's values** (`readPage` of `session.ts`, #21) is done only where the site has cookies in the store and the app names a value of its page. A script (`scripting.executeScript`, `injectImmediately`) gives the host it ran on and the values it found, so that a tab that moved on to another site gives nothing.
  - First the open tabs of the site in the store that are loaded, the site's own host first. A tab that Firefox unloaded (`discarded`: a restored session's tabs until they are clicked, and those it unloads to save memory) runs no script, and is passed over without one being tried: nothing of the owner's tabs is woken, reloaded, moved or closed.
  - Where a value is still missing, the extension opens the site in a tab of its own (`readOwnTab`), in the background and in that same store (`tabs.create` with `active: false` and `cookieStoreId`), at the origin of one of the site's tabs, one that gave nothing first, else at `https://<site>/`. It is read as soon as a script runs in it, and again until every value is there, or the page has finished loading and `SETTLE_TIME` (a second) has passed, since the page's script may set a value only then, or `PAGE_TIME` (15 seconds) is up. A page that ends on another site is not read, and one that ends on an error page, where no script runs, is given up once it has loaded. The tab is closed again in every case, and only that tab; one the owner closed first is no error. It needs no permission of its own: opening and closing a tab need none, and its address is seen through the leave to read the site. The reading is part of the sending, which keeps the background script awake.
  - The session says how the page was read (`PageRead`): read; could not be read, as it did not load, led to another site or did not load in time; or not asked. A sending says either that the page has no such value (sign in there) or that it could not be read for it and why (open the site in a tab of that container and send again).
- **Which cookie store** (`stores.ts`, #5): the default one and each container (Firefox's "contextual identities", named by `contextualIdentities.query`), never a private window's, which is not meant to be kept. A site with cookies in one store is read from that one. Where several have them, it is read from the store chosen for it in its row of the options page (`chosenStores` of `settings.ts`, by site, as the store's `cookieStoreId`), and until one is chosen, from the default store where it has them, else from the first container in Firefox's order: a visit without signing in leaves cookies too, and nothing tells a session's from the others for every site. A chosen container that is gone, or has no cookie of the site any more, is said in the row, and the site is read as if nothing had been chosen. The row says which container a site is read from, where it is one, and offers the others by their names ("No container" for the default store). A sending says which container a session came from; the session sent says nothing of it, and the app keeps one session per site. `cookies.getAllCookieStores` is not asked: it lists only the stores that have a tab open. Where containers are switched off, Firefox says they are disabled, and the default store alone is read, with nothing said of containers.
- **`contextualIdentities`** is a required permission: Firefox takes it only as one (it refuses it in `optional_permissions`), it adds no line to the note at install, and while the extension is installed it keeps container tabs turned on (`privacy.userContext.extension`). That was found in Firefox 161.
- **Its values are secrets.** No value of a cookie or of the page's storage is shown, logged, kept in the extension's storage or put into an error. They go from the browser's API into the one request (`app.ts`) and nowhere else. A request sends nothing of the browser's own (`credentials: "omit"`) and follows no redirect.
- **Leave to read a site** is an optional host permission (`optional_host_permissions`: every site), asked for the site and the hosts below it (`originsFor` of `sites.ts`) when it is first sent. Firefox asks the owner only for a request made while it handles a click, and a question from the popup would close it, so it is asked on the options page, from the click itself, before anything is awaited (`send` of `Options.tsx`). The popup says which sites lack it.
- **Each answer of the app is said in one place** (`words.ts`), the app's `detail` as it gives it: connected, the token not the app's (401), nothing answering, something that is not the app, another version of the contract; of a site sent, how many cookies, what of the page's storage the app still misses (the page has none, or could not be read for it and why, in the same words after a sending and in a site's row: `missingWords`), refused and why, not signed in to in the browser, no leave yet; of a check, signed in as whom, not signed in, or could not be told, in the same words after a sending and in a site's row (`answerWords`), where it also says when it was asked.
- **Each answer is shown in one tone** (`tones.ts`), the same wherever it is shown. Of a site sent: signed in is `ok`; not signed in, not signed in to in the browser, refused, not read and a problem are `danger`; a check that could not tell or was not made, a value of the page the app still misses, and no leave yet are `warn`; sent without a check is `quiet`. An answer is in the same tone after a sending and in a site's row (`answerTone`); a check the app refused is `warn` (`checkTone`). Of what stands between the extension and the app: not connected yet is `quiet`; nothing answering, too slow, another version of the contract and an answer it does not understand are `warn` (start the app, update one of the two); the token not the app's, not the app and any other answer are `danger`.
- **`data_collection_permissions`** declares `authenticationInfo`: Mozilla counts as transmission whatever is "handled outside the add-on or the local browser", the app included, and a session is authentication information.
- Nothing is sent or checked by itself yet, only on a click.

## UI

The pages look like a page of Media Toolkit, and are built as the app's are: Tailwind 4 through its Vite plugin (`wxt.config.ts`), the app's theme, Geist, lucide's icons and the app's shadcn/ui primitives on Base UI. The rules are the app's (`src/frontend/.cursor/rules/ui-and-icons.mdc` in nicentra/media-toolkit), in the extension's words.

- **The theme is the app's.** `src/ui/theme.css` follows `src/frontend/src/index.css` of nicentra/media-toolkit: its tokens, radius, shadows, base layer and utilities, as far as the pages use them; its top says what it leaves out. A change to the app's theme is carried over there. Both pages import it from their `main.tsx`. Tailwind 4 needs no config file, and there is none.
- **Dark only**, as the app is: one palette, `color-scheme: dark`.
- **Build from the primitives in `src/ui`**: `button.tsx`, `input.tsx`, `label.tsx`, `field.tsx`, `badge.tsx`, `spinner.tsx`, `select.tsx`, one import each (`@/ui/button`) and no barrel file. They are copies of the app's `src/frontend/src/components/ui` with only their imports changed, and their class names and variants stay the app's, so that a copy in either direction stays a copy. A primitive a page needs that is not here yet is copied from there the same way, never drawn by hand. Classes are merged with `cn` of `src/ui/utils.ts`.
- **A tool's parts are built from the blocks in `src/ui`**: `PageHeader` (the extension's icon, name and version), `ToolSection`, `ToolPart` and `PartHeading` (a tool's section as the app's Settings page heads one, with a panel of parts), `Standing` (a line that says how something stands, with the icon of its tone), `Problem` (an alert in a box of its tone) and `ToneIcon`. The popup's are `compact`.
- **Icons are `lucide-react`.** Never a raw `<svg>` in a component. The extension's own icon, `public/icon.svg`, is shown as an `<img>`.
- **Colours are the semantic tokens**: `bg-background`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `text-brand`, `border-border`, `ring-ring`, never a raw palette colour such as `text-amber-300`. Status is `success`, `warning` and `destructive`, which a `Tone` names `ok`, `warn` and `danger`. Hairlines and tints on the dark surfaces are white at low alpha (`border-white/10`). A panel is `surface`.
- **An icon-only control gets a tooltip and an `aria-label`**: the app's `tooltip.tsx` and its `Tip`, carried over with the first such control. There is none yet.
- **The words carry the meaning.** An icon says nothing to a screen reader (`aria-hidden`), and neither does a spinner beside words that say what is asked. The roles (`status`, `alert`) and the live regions are the page's, given to a block as it is used.
- **Motion** honours `prefers-reduced-motion`, as the app's style sheet does. The options page rises into place, with the app's ambient light behind it; the popup is there at once, on the plain background.
- **Nothing is fetched from the web.** Geist and Geist Mono are bundled (`@fontsource-variable/geist`, `geist-mono`) and loaded from the extension itself.
- **Focus is shown.** The primitives' rings are the app's (`focus-visible:ring-3`); a panel's parts have room around their controls so that no ring is cut off.

## Conventions

- **Imports are written out.** WXT's auto-imports are off (`imports: false`), so that Biome and the type checker see every name: `browser` comes from `wxt/browser`, WXT's helpers from `#imports`. What is in `src/ui` is imported as `@/ui/…`: `@` is WXT's alias for `src/`, which the build, the types (`.wxt/tsconfig.json`) and Vitest (`WxtVitest`) all know. The rest is imported by relative paths.
- **Firefox only.** No code path, manifest key or test is there for another browser. An API that only Firefox has may be missing from the types of `browser`, which follow Chrome's; add it by a declaration, never by a cast to `any`.
- Biome formats and lints everything, as in Media Toolkit (two spaces, 88 columns, double quotes), CSS with Tailwind's directives (`css.parser.tailwindDirectives`). A commit runs it on the staged files.

## Releases

A release is a tag `vX.Y.Z` with a GitHub Release, and its version is worked out from the commits on `main` by release-please.

- **Nobody edits the version or `CHANGELOG.md` by hand.** Every merge to `main` updates one open pull request, `chore(main): release X.Y.Z`, which bumps `version` in `package.json` and writes the changelog from the commits since the last release. The extension's own version is `package.json`'s: WXT writes it into `manifest.json`. Biome leaves `CHANGELOG.md` out (`files.includes` of `biome.json`): release-please writes it in a form of its own, which the formatter would refuse.
- **Merging that pull request is the release.** It tags the commit and publishes the GitHub Release, and the same run attaches the packed extension to it: the two files of `pnpm run zip`, the build and the sources it was built from. They are not signed, so a release Firefox loads the build as a temporary add-on only.
- **A pull request's title decides the bump**, since it becomes the commit on `main`: `fix` and `perf` the patch version, `feat` the minor. Any other type (`chore`, `docs`, `refactor`, `test`, `ci`) makes no release by itself and is in no changelog.
- **The version stays below 1.0 until the core features are in.** Until then a breaking change (`!`, `BREAKING CHANGE:`) bumps the minor version too. 1.0.0 is asked for once the owner says so, by a pull request whose description ends with `Release-As: 1.0.0`.
- GitHub starts no workflow for a pull request that GitHub Actions opened, so the release pull request shows no checks. It changes the version and the changelog alone, and what it releases passed the checks as it was merged.

## Tests

Every change to code comes with tests in the same pull request, and a test is there because it would fail if behaviour someone relies on broke: a rule the code decides, an edge that bites, a contract between parts, a bug reproduced before it is fixed. No test of a constant, of a library doing its job, or of "renders without crashing".

- **Unit tests** sit beside the code as `*.test.ts(x)`, in `src/` and in `scripts/`, and run on Vitest with Testing Library. WXT's plugin puts an in-memory `browser` in place of the extension API (`fakeBrowser` of `wxt/testing/fake-browser`). It implements storage, tabs, windows, alarms, notifications, web navigation and a part of `runtime`; whatever else a test needs (`runtime.getManifest`, `cookies`) it stubs with `vi.spyOn`.
  - Firefox's containers, which `fakeBrowser` lacks, are `promised.contextualIdentities` of `src/test/browser.ts`: none, until a test stubs its `query`.
  - Vitest's `spyOn` sees only the last overload of a function, which in the extension API is the one with a callback. `promised` of `src/test/browser.ts` is the same objects seen by the overloads that return a promise: `vi.spyOn(promised.cookies, "getAll").mockResolvedValue(…)`. A function a test needs that is not there yet is added there.
  - `browserTabs` of `src/test/tabs.ts` puts the browser's tabs in place: the tabs that are open, each with what its page keeps and whether Firefox unloaded it, and the tab the extension opens for a page, look by look as it loads. `overTime` runs a reading with the clock in the test's hands, and says how long it took.
  - `fakeMediaToolkit` of `src/test/fake-media-toolkit.ts` puts a stand-in for the app's routes in place of `fetch`: it answers as the contract says, refuses a wrong token with 401, and writes down what arrived.
  - happy-dom loads no CSS: nothing in a unit test may depend on a style. A test finds what it looks for by its role, its name or its words.
  - A test of a script runs in Node, not in happy-dom, and says so in its first line (`// @vitest-environment node`).
- **Browser tests** (`tests/e2e/*.test.ts`) drive the built extension in a real Firefox through Selenium. They are for what only a real browser shows: that Firefox takes the manifest, that a page of the extension works under its content security policy, that a content script meets its site, that a permission is granted from a click, that the background script is not stopped in the middle of a sending. Keep them few.
  - Playwright cannot load an extension into Firefox, which is why they are not written with it.
  - Since Firefox 153 a driver opens an extension's own pages only with access to the browser's privileged side: geckodriver is started with `--allow-system-access`.
  - Firefox gives an add-on's pages a random host in every profile. `firefox.ts` fixes it (the `extensions.webextensions.uuids` preference), and `page("popup.html")` is the address of a page.
  - Nobody can click Firefox's own question when the extension asks for an optional permission: `firefox.ts` sets `extensions.webextOptionalPermissionPrompts` to false, and a request is granted without one.
  - No real site and no real app: `stand-ins.ts` starts servers on this machine. Media Toolkit's routes are on `127.0.0.1`, a site that signs the browser in (a cookie and a value of its local storage) is on `localhost`; `?as=<mark>` marks both, so that two stores' sessions differ.
  - What only a test does to the browser (a container made, a cookie put into it, a tab unloaded with `tabs.discard`) is done on the extension's own page, through its API (`inExtension` of `pages.ts`).
  - Nothing answers at `https://localhost/`, the address the extension opens for the stand-in site where no tab of it is open: Firefox shows its error page there, which is how a page that could not be read is tested.
  - geckodriver keeps Ctrl down for what follows a chord in the same `sendKeys`: send a chord by itself.
  - `startFirefox` takes preferences: `extensions.background.idle.timeout` has Firefox stop the idle background script after seconds, not half a minute. It writes down every change of the background script's state as Firefox's own side sees it (`backgroundChanges`: `running`, `suspending`, `stopped`, `starting`), which no page of the extension can see, and can stop it as a browser that quits does (`stopBackground`, Firefox's own `terminateBackground`). Both go through the privileged side the driver may reach.
  - The stand-in app can answer a check late (`checkAfter`), and notes when each request came, was answered, or was dropped by the browser before it was answered (`happened`).
- A pull request passes `pnpm run test:all`, which is what CI runs.

## web-ext's lint

`pnpm run lint:ext` (`scripts/lint-ext/main.ts`) runs `web-ext lint` on `.output/firefox-mv3` and reads its report. Every error fails it, and so does every warning that is not on the list in `scripts/lint-ext/known-warnings.ts`. Notices are printed and fail nothing. `judge.ts` decides, and its tests say the rule.

- A known warning is told by its code, by its file as a pattern (`chunks/*.js`: a chunk's name and hash change from build to build, and with the libraries in it), and by the code it points at: `flagged` has to start at the warning's line and column, with `before` right before it. Both are copied from the built chunk with the minifier's names written as `{}`, or as `{name}` where the same name has to stand again, so that another build of the same code matches and other code does not. `most` is how many one file may have.
- Today's one is React DOM's handling of `dangerouslySetInnerHTML`, twice in the chunk the pages share. README.md says why it is safe.
- **Adding one** is one entry in that list, and only after reading the flagged code: build, run `pnpm run lint:ext` to see the file, line and column, read the code there, find the file of the dependency it comes from in `node_modules` and what that code is for, and check that nothing in `src/` reaches it. That goes into its `reason`. A warning in the extension's own code is fixed, never listed. The pull request that adds one says what was found, and README.md names it beside React DOM's.
- A known warning that the report no longer has is printed as such, and its entry can go.

## Firefox MCP

`.mcp.json` starts Mozilla's Firefox MCP server from `node_modules`: a headless Firefox with an empty profile, for looking at the extension while working on it.

- `install_extension` with `type: "path"` and the absolute path of `.output/firefox-mv3` loads the build (run `pnpm run build` first).
- The extension's pages are then at `moz-extension://6e1c3f6a-3c9e-4b7e-9d53-0a1f4d2b7c11/`, the host the browser tests use: `popup.html` is the popup, `options.html` the options page. They open because the server's Firefox is given `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`; without it, Firefox refuses the navigation.
- It is for looking and trying. What has to hold is a test.
