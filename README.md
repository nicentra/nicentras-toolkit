# Nicentra's Toolkit

A Firefox extension that holds my own browser tools. It holds none yet: its toolbar button opens a popup that says hello and which version is installed.

It is built with [WXT](https://wxt.dev), React and TypeScript, for Firefox only (Manifest V3, Firefox 142 or newer).

## Set-up

A machine needs [pnpm](https://pnpm.io) and Firefox. The install downloads the Node that `package.json` names.

```bash
pnpm install
```

## Commands

Every command is a script in `package.json`, run as `pnpm run <script>`.

| Task                                                                                 | Command              |
| ------------------------------------------------------------------------------------ | -------------------- |
| Development: a Firefox of its own with the extension loaded, updated as files change | `pnpm run dev`       |
| Build the extension into `.output/firefox-mv3`                                       | `pnpm run build`     |
| Pack the build, and its sources, into zip files in `.output`                         | `pnpm run zip`       |
| Lint and check the formatting (Biome)                                                | `pnpm run lint`      |
| Format, and apply the safe fixes                                                     | `pnpm run fmt`       |
| TypeScript types                                                                     | `pnpm run typecheck` |
| Unit tests (`pnpm run test:watch` keeps them running)                                | `pnpm run test`      |
| Build, then the browser tests in a headless Firefox                                  | `pnpm run test:e2e`  |
| Lint the built extension as Mozilla's add-on site does (web-ext; see below)          | `pnpm run lint:ext`  |
| Lint, types and unit tests                                                           | `pnpm run check`     |
| All of the above                                                                     | `pnpm run test:all`  |

## Trying it in Firefox

- `pnpm run dev` opens a separate Firefox with an empty profile and the extension in it. An edit reaches an open page of the extension without a reload.
- In your own Firefox: `pnpm run build`, then open `about:debugging`, choose "This Firefox" and "Load Temporary Add-on…", and pick `.output/firefox-mv3/manifest.json`. A temporary add-on is gone when Firefox restarts. A release Firefox keeps only add-ons that Mozilla signed, and signing is not set up yet.

## web-ext's lint

`pnpm run lint:ext` lints the built extension with web-ext, as Mozilla's add-on site does when it signs one. It fails on any error, and on any warning that is not on the list of known ones in `scripts/lint-ext/known-warnings.ts`, each of which says whose code it is and why it is there. It prints the known warnings it let through, one line each.

There is one known warning today, found twice in the chunk of code the pages share: `UNSAFE_VAR_ASSIGNMENT`, "Unsafe assignment to innerHTML". Both are React DOM's own code, not the extension's: `setProp` and `setPropOnCustomElement` in `react-dom/cjs/react-dom-client.production.js`, where a component's `dangerouslySetInnerHTML` is written into its element. The extension uses neither `dangerouslySetInnerHTML` nor `innerHTML`, so no value of its own reaches that code. That is the answer to a reviewer at the add-on site who asks about them.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request: lint, types, unit tests, the build, the browser tests in Firefox and web-ext's lint. When a pull request is merged, the same runs on `main`, and the build that passed is kept as an artifact of that run, named after its version and commit. The artifact is the extension's folder: unpacked, Firefox loads it as above.

## Firefox for an agent

`.mcp.json` gives Claude Code Mozilla's [Firefox MCP server](https://github.com/mozilla/firefox-mcp), installed with the project's other dependencies. It starts a headless Firefox with an empty profile, never your own, and can install the built extension there, open its pages, click, read the console and take screenshots.
