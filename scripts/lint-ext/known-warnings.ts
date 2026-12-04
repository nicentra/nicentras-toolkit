// The warnings of web-ext's lint that `pnpm run lint:ext` lets through. Any
// other warning, and any error, fails it.
//
// A warning goes on this list only once someone has read the code it points at
// in the build and shown whose it is: the file of the dependency it comes from,
// what that code is for, and that no value of the extension's own reaches it.
// That goes into `reason`. Its code is copied from the built chunk, with the
// minifier's names written as `{}` or `{name}` (see `KnownWarning` in
// `judge.ts`), so that the next build, which names things otherwise, still
// matches, and other code does not.
import type { KnownWarning } from "./judge.ts";

export const KNOWN_WARNINGS: KnownWarning[] = [
  {
    code: "UNSAFE_VAR_ASSIGNMENT",
    file: "chunks/*.js",
    before:
      "case`dangerouslySetInnerHTML`:if({v}!=null){if(typeof {v}!=`object`||!(`__html`in {v}))throw Error({}(61));if({h}={v}.__html,{h}!=null){if({}.children!=null)throw Error({}(60));{}?.__html!=={h}&&(",
    flagged: "{}.innerHTML={h}",
    most: 2,
    what: "React DOM sets innerHTML for dangerouslySetInnerHTML",
    reason:
      "React DOM's own code: `setProp` and `setPropOnCustomElement` of " +
      "react-dom/cjs/react-dom-client.production.js (19.3.1), the case " +
      "`dangerouslySetInnerHTML`, which writes a component's `__html` into the " +
      "element. It runs only for a component given that prop, and nothing in " +
      "src/ uses it or innerHTML: no value of the extension's reaches it.",
  },
];
