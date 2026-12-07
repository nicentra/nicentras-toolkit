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
//
// There is none today. React DOM's two assignments to innerHTML, the one entry
// there was, are taken out of it by `patches/react-dom.patch`: Mozilla's add-on
// site shows every warning to whoever looks at a version there.
import type { KnownWarning } from "./judge.ts";

export const KNOWN_WARNINGS: KnownWarning[] = [];
