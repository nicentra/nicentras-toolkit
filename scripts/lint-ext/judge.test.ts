// @vitest-environment node
import { describe, expect, it } from "vitest";
import { judge, type KnownWarning, type Message, type Report } from "./judge.ts";

// React DOM's two assignments to innerHTML as a build minified them
// (`setProp`, then `setPropOnCustomElement`), cut short around them, and the
// entry that let them through, until `patches/react-dom.patch` took them out of
// React DOM. They stay the example of a known warning.
const SET_PROP =
  "case`dangerouslySetInnerHTML`:if(r!=null){if(typeof r!=`object`||!(`__html`in r))throw Error(s(61));if(n=r.__html,n!=null){if(i.children!=null)throw Error(s(60));a?.__html!==n&&(e.innerHTML=n)}}break;case`multiple`:e.multiple=r;";
const ON_CUSTOM_ELEMENT =
  "function tp(e,t,n,r,i,a){switch(n){case`style`:Tn(e,r,a);return;case`dangerouslySetInnerHTML`:if(r!=null){if(typeof r!=`object`||!(`__html`in r))throw Error(s(61));if(n=r.__html,n!=null){if(i.children!=null)throw Error(s(60));a?.__html!==n&&(e.innerHTML=n)}}break;case`children`:";
// The extension's own assignment, which no list may let through.
const OWN = "function show(t){document.body.innerHTML=t}";

const KNOWN: KnownWarning[] = [
  {
    code: "UNSAFE_VAR_ASSIGNMENT",
    file: "chunks/*.js",
    before:
      "case`dangerouslySetInnerHTML`:if({v}!=null){if(typeof {v}!=`object`||!(`__html`in {v}))throw Error({}(61));if({h}={v}.__html,{h}!=null){if({}.children!=null)throw Error({}(60));{}?.__html!=={h}&&(",
    flagged: "{}.innerHTML={h}",
    most: 2,
    what: "React DOM sets innerHTML for dangerouslySetInnerHTML",
    reason: "React DOM's own code, which no value of the extension's reaches.",
  },
];

const CHUNK = "chunks/popup-CSElYuNM.js";

/** A build of one chunk, whose ninth line is the code given. */
function build(line9: string, file = CHUNK) {
  const lines = ["", "", "", "", "", "", "", "", line9];
  return (asked: string, line: number) =>
    asked === file ? lines[line - 1] : undefined;
}

/** web-ext's warning of an assignment to innerHTML at the `nth` one on line 9. */
function innerHtmlAt(line9: string, nth: number, file = CHUNK): Message {
  let at = -1;
  for (let i = 0; i <= nth; i++) at = line9.indexOf(".innerHTML=", at + 1);
  // web-ext points at the object assigned to, and counts columns from 1.
  const object = /[\w$.]+$/.exec(line9.slice(0, at))?.[0] ?? "";
  return {
    code: "UNSAFE_VAR_ASSIGNMENT",
    message: "Unsafe assignment to innerHTML",
    file,
    line: 9,
    column: at - object.length + 1,
  };
}

function report(warnings: Message[], more: Partial<Report> = {}): Report {
  return { errors: [], warnings, notices: [], ...more };
}

const REACT = SET_PROP + ON_CUSTOM_ELEMENT;
const BOTH = [innerHtmlAt(REACT, 0), innerHtmlAt(REACT, 1)];

describe("judge", () => {
  it("lets React DOM's two assignments through, and nothing fails", () => {
    const verdict = judge(report(BOTH), build(REACT), KNOWN);
    expect(verdict.passes).toBe(true);
    expect(verdict.known).toHaveLength(2);
    expect(verdict.unseen).toEqual([]);
  });

  it("knows them under other names and in a chunk of another name", () => {
    // As another build minifies them: other names, and the chunk called `theme`.
    const renamed = REACT.replaceAll("a?.__html", "o?.__html").replaceAll("s(6", "i(6");
    const file = "chunks/theme-CrGt2oZY.js";
    const warnings = [innerHtmlAt(renamed, 0, file), innerHtmlAt(renamed, 1, file)];
    const verdict = judge(report(warnings), build(renamed, file), KNOWN);
    expect(verdict.passes).toBe(true);
  });

  it.each([
    [
      "the extension's own assignment in the same chunk",
      REACT + OWN,
      [...BOTH, innerHtmlAt(REACT + OWN, 2)],
    ],
    [
      "a third copy of React's in the same chunk",
      REACT + SET_PROP,
      [...BOTH, innerHtmlAt(REACT + SET_PROP, 2)],
    ],
    [
      "a known warning whose place now holds other code",
      OWN + REACT,
      [innerHtmlAt(OWN + REACT, 0), innerHtmlAt(OWN + REACT, 1)],
    ],
    [
      "React's code that assigns another value than the `__html` it checked",
      REACT.replace("(e.innerHTML=n)", "(e.innerHTML=t)"),
      BOTH,
    ],
  ])("fails on %s", (_, line9, warnings) => {
    const verdict = judge(report(warnings), build(line9), KNOWN);
    expect(verdict.passes).toBe(false);
    expect(verdict.failing).toHaveLength(1);
  });

  it("fails on React's code where it is not in a chunk of the build", () => {
    const file = "popup.js";
    const warnings = [innerHtmlAt(REACT, 0, file), innerHtmlAt(REACT, 1, file)];
    const verdict = judge(report(warnings), build(REACT, file), KNOWN);
    expect(verdict.failing).toHaveLength(2);
  });

  it("fails on another warning at a known place", () => {
    const other = { ...innerHtmlAt(REACT, 0), code: "UNSAFE_VAR_ASSIGNMENT_OUTERHTML" };
    const verdict = judge(report([other, BOTH[1] as Message]), build(REACT), KNOWN);
    expect(verdict.failing.map((j) => j.message)).toEqual([other]);
  });

  it("fails on any error, and lets a notice through", () => {
    const error = { code: "MANIFEST_FIELD_REQUIRED", message: "name is missing" };
    const notice = { code: "PREDEFINED_MESSAGE_NAME", message: "a notice" };
    const verdict = judge(
      report(BOTH, { errors: [error], notices: [notice] }),
      build(REACT),
      KNOWN,
    );
    expect(verdict.passes).toBe(false);
    expect(verdict.failing.map((j) => j.message)).toEqual([error]);
    expect(verdict.notices.map((j) => j.message)).toEqual([notice]);
  });

  it("says a known warning the report no longer has, and passes", () => {
    const verdict = judge(report([]), build(REACT), KNOWN);
    expect(verdict.passes).toBe(true);
    expect(verdict.unseen).toEqual(KNOWN);
  });
});
