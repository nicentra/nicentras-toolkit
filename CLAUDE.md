# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Nicentra's Toolkit is a Firefox extension that holds the owner's own browser tools: one extension that tools are added to over time, among them what used to be user scripts. It holds none yet; the popup says hello and which version is installed. It is for Firefox only, on Manifest V3.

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

- `wxt.config.ts`: the build and the manifest. WXT writes `manifest.json` from it and from the files in `src/entrypoints/`; no manifest is written by hand.
- `src/entrypoints/`: one file or folder for each part of the extension (`popup/` today). A tool for one site is a content script there that names its site in its own `matches`.
- `public/`: files copied into the extension as they are (the icon). It is at the root, not in `src/`.
- `tests/e2e/`: the browser tests, and `firefox.ts`, which starts the Firefox they run in.
- `scripts/`: the repository's own scripts, TypeScript that Node runs as it is. `scripts/lint-ext/` is `pnpm run lint:ext` (see "web-ext's lint" below).
- `.github/workflows/ci.yml`: what a pull request has to pass, and the build kept when one is merged.

## Conventions

- **Imports are written out.** WXT's auto-imports are off (`imports: false`), so that Biome and the type checker see every name: `browser` comes from `wxt/browser`, WXT's helpers from `#imports`.
- **Firefox only.** No code path, manifest key or test is there for another browser. An API that only Firefox has may be missing from the types of `browser`, which follow Chrome's; add it by a declaration, never by a cast to `any`.
- Biome formats and lints everything, as in Media Toolkit (two spaces, 88 columns, double quotes). A commit runs it on the staged files.

## Tests

Every change to code comes with tests in the same pull request, and a test is there because it would fail if behaviour someone relies on broke: a rule the code decides, an edge that bites, a contract between parts, a bug reproduced before it is fixed. No test of a constant, of a library doing its job, or of "renders without crashing".

- **Unit tests** sit beside the code as `*.test.ts(x)`, in `src/` and in `scripts/`, and run on Vitest with Testing Library. WXT's plugin puts an in-memory `browser` in place of the extension API (`fakeBrowser` of `wxt/testing/fake-browser`). It implements storage, tabs, windows, alarms, notifications, web navigation and a part of `runtime`; whatever else a test needs (`runtime.getManifest`, `cookies`) it stubs with `vi.spyOn(fakeBrowser.…)`.
- **Browser tests** (`tests/e2e/*.test.ts`) drive the built extension in a real Firefox through Selenium. They are for what only a real browser shows: that Firefox takes the manifest, that a page of the extension works under its content security policy, that a content script meets its site. Keep them few.
  - Playwright cannot load an extension into Firefox, which is why they are not written with it.
  - Since Firefox 153 a driver opens an extension's own pages only with access to the browser's privileged side: geckodriver is started with `--allow-system-access`.
  - Firefox gives an add-on's pages a random host in every profile. `firefox.ts` fixes it (the `extensions.webextensions.uuids` preference), and `page("popup.html")` is the address of a page.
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
- The extension's pages are then at `moz-extension://6e1c3f6a-3c9e-4b7e-9d53-0a1f4d2b7c11/`, the host the browser tests use: `popup.html` is the popup. They open because the server's Firefox is given `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`; without it, Firefox refuses the navigation.
- It is for looking and trying. What has to hold is a test.
