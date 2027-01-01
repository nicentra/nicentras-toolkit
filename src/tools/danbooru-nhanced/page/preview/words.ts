// Words that somebody else wrote on Danbooru, built for the page (#111): the
// body of a note, which is HTML with styles, and an artist's commentary,
// which is DText, Danbooru's own marks. None of it goes into the page as it
// is written. It is read, and built anew from a short list of elements: line
// breaks, bold, italic, underlined, struck through, small and large text,
// and links by `http:` or `https:`. Everything else is its text, and no
// attribute of it is taken but a link's address, once it is read as one.
import { h } from "../h";

/** How much of what was written is read, and how many letters of it are shown. */
const READ = 20_000;
const SHOWN = 5_000;
/** How deep marks in marks are followed; what is deeper is its text. */
const DEEP = 20;

/** What a mark is built as. */
type Mark = "b" | "i" | "u" | "s" | "small" | "large" | "link";

const made: Readonly<Record<Exclude<Mark, "link">, () => HTMLElement>> = {
  b: () => h("b"),
  i: () => h("i"),
  u: () => h("u"),
  s: () => h("s"),
  small: () => h("small"),
  large: () => h("span", { class: "dbx-lb-large" }),
};

/** An address as a link may have it, read from where Danbooru's own pages are; null for any other. */
function linkOf(address: string): string | null {
  // "#…" is a place in the page of Danbooru's that it was written for.
  if (!address.trim() || address.trim().startsWith("#")) return null;
  try {
    const url = new URL(address.trim(), "https://danbooru.donmai.us/");
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Builds the words: text, breaks and marks, one after the other. Breaks are
 * kept back until words follow, so that there are none at the start or the
 * end, and no more than one empty line between two.
 */
function writer() {
  const root = h("div");
  const open: { mark: Mark; element: HTMLElement }[] = [];
  let breaks = 0;
  let left = SHOWN;
  let begun = false;
  const at = () => open.at(-1)?.element ?? root;

  function text(words: string) {
    const lines = words.split("\n");
    lines.forEach((line, index) => {
      if (index > 0) newline();
      const said = line.replace(/\s+/g, " ");
      if (left <= 0 || !said || (said === " " && (breaks > 0 || !begun))) return;
      if (begun) for (; breaks > 0; breaks -= 1) at().append(h("br"));
      breaks = 0;
      begun = true;
      // Half a letter that is written in two parts is left out at the cut.
      const cut = said.slice(0, left).replace(/[\uD800-\uDBFF]$/, "");
      at().append(said.length > left ? `${cut}…` : said);
      left -= said.length;
    });
  }
  function newline() {
    breaks = Math.min(2, breaks + 1);
  }

  return {
    text,
    newline,
    /** What follows stands on a line of its own. */
    block() {
      breaks = Math.max(1, breaks);
    },
    /** Whether enough is shown: the rest need not be read. */
    get full() {
      return left <= 0;
    },
    start(mark: Mark, address = "") {
      const url = mark === "link" ? linkOf(address) : null;
      if (mark === "link" && !url) return false;
      const element =
        mark === "link"
          ? h("a", {
              href: url ?? undefined,
              target: "_blank",
              rel: "noopener noreferrer",
            })
          : made[mark]();
      at().append(element);
      open.push({ mark, element });
      return true;
    },
    /** End the last mark of this kind, and those begun within it; nothing where none is. */
    end(mark: Mark) {
      const from = open.findLastIndex((one) => one.mark === mark);
      if (from === -1) return;
      // What holds no words would be a link that is seen by the keys alone.
      for (const { element } of open.splice(from).toReversed())
        if (!element.textContent) element.remove();
    },
    get depth() {
      return open.length;
    },
    /** What was built; null where there are no words. */
    done(): Node[] | null {
      for (const { element } of open.splice(0).toReversed())
        if (!element.textContent) element.remove();
      let last: Node = root;
      while (last.lastChild) last = last.lastChild;
      if (last.nodeType === Node.TEXT_NODE)
        last.nodeValue = last.nodeValue?.trimEnd() ?? "";
      return begun ? [...root.childNodes] : null;
    },
  };
}

/** The marks by the HTML elements that say them. */
const ELEMENTS: Readonly<Record<string, Mark>> = {
  b: "b",
  strong: "b",
  h1: "b",
  h2: "b",
  h3: "b",
  h4: "b",
  h5: "b",
  h6: "b",
  i: "i",
  em: "i",
  u: "u",
  ins: "u",
  s: "s",
  strike: "s",
  del: "s",
  small: "small",
  big: "large",
  a: "link",
};

/** The elements that stand on lines of their own. */
const BLOCKS = new Set(
  "blockquote center div dd dl dt h1 h2 h3 h4 h5 h6 hr li ol p pre table tn tr ul".split(
    " ",
  ),
);

/** What is no words, whatever it holds. */
const WORDLESS = new Set("script style template noscript iframe rp".split(" "));

/** A note's body, HTML as somebody wrote it, as nodes for the page; null where it has no words. */
export function fromHtml(body: string): Node[] | null {
  const out = writer();
  // Parsed into a document of its own, which runs and loads nothing, and only read.
  const parsed = new DOMParser().parseFromString(body.slice(0, READ), "text/html");

  function walk(node: Node) {
    if (out.full) return;
    if (node.nodeType === Node.TEXT_NODE) {
      out.text(node.nodeValue ?? "");
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const tag = element.localName;
    if (WORDLESS.has(tag)) return;
    if (tag === "br") {
      out.newline();
      return;
    }
    if (out.depth >= DEEP) {
      out.text(element.textContent ?? "");
      return;
    }
    const block = BLOCKS.has(tag);
    if (block) out.block();
    // The reading of a word, over it on Danbooru: behind it here.
    if (tag === "rt") out.text(" (");
    const mark = Object.hasOwn(ELEMENTS, tag) ? ELEMENTS[tag] : undefined;
    const began =
      mark !== undefined && out.start(mark, element.getAttribute("href") ?? "");
    for (const child of element.childNodes) walk(child);
    if (began) out.end(mark);
    if (tag === "rt") out.text(")");
    if (block) out.block();
  }
  for (const child of parsed.body.childNodes) walk(child);
  return out.done();
}

const ENTITIES: Readonly<Record<string, string>> = {
  "&lt;": "<",
  "&gt;": ">",
  "&amp;": "&",
  "&quot;": '"',
};

/** An address without brackets around it: not the full stop or the comma that ends its sentence. */
const ADDRESS = String.raw`(?:https?:\/\/|\/)[^\s\[\]()<>"]{0,1999}[^\s\[\]()<>".,:;!?]`;

/**
 * The marks of DText, as Danbooru's help lists them (`help:dtext`), each
 * tried where the reading is at, in this order.
 */
const DTEXT: readonly {
  at: RegExp;
  /** Only where a line begins. */
  line?: true;
  /** Writes a link, which is passed over in the words of another. */
  link?: true;
  write: (out: ReturnType<typeof writer>, match: RegExpExecArray) => void;
}[] = [
  // "words":[address], "words":address
  {
    at: new RegExp(
      String.raw`"([^"\n]{1,1000})":(?:\[([^\s\]]{1,2000})\]|(${ADDRESS}))`,
      "y",
    ),
    link: true,
    write: (out, [, words = "", inBrackets, bare]) =>
      link(out, words, inBrackets ?? bare ?? ""),
  },
  // [[a page of the wiki]], [[page|words]], [[page (of a kind)|]]
  {
    at: /\[\[([^[\]|\n]{1,500})(?:\|([^[\]|\n]{0,500}))?\]\]/y,
    write: (out, [, page = "", words]) =>
      out.text(words || (words === "" ? page.replace(/\s*\([^()]*\)$/, "") : page)),
  },
  // {{a search}}, {{search|words}}
  {
    at: /\{\{([^{}|\n]{1,500})(?:\|([^{}|\n]{1,500}))?\}\}/y,
    write: (out, [, search = "", words]) => out.text(words ?? search),
  },
  // [address](words), [words](address)
  {
    at: new RegExp(String.raw`\[(${ADDRESS})\]\(([^()\n]{1,1000})\)`, "y"),
    link: true,
    write: (out, [, address = "", words = ""]) => link(out, words, address),
  },
  {
    at: new RegExp(String.raw`\[([^[\]\n]{1,1000})\]\((${ADDRESS})\)`, "y"),
    link: true,
    write: (out, [, words = "", address = ""]) => link(out, words, address),
  },
  // [url]address[/url], [url=address]words[/url], <a href="address">words</a>
  {
    at: /\[url\]([^\s[\]]{1,2000})\[\/url\]/iy,
    link: true,
    write: (out, [, address = ""]) => link(out, address, address),
  },
  {
    at: /\[url=([^\s\]]{1,2000})\]([^\n[\]]{1,1000})\[\/url\]/iy,
    link: true,
    write: (out, [, address = "", words = ""]) => link(out, words, address),
  },
  {
    at: /<a href="([^"\s]{1,2000})">([^\n<>]{1,1000})<\/a>/iy,
    link: true,
    write: (out, [, address = "", words = ""]) => link(out, words, address),
  },
  // <address>, address
  {
    at: /<(https?:\/\/[^\s<>]{1,2000})>/iy,
    link: true,
    write: (out, [, address = ""]) => link(out, address, address),
  },
  {
    // Not the full stop or the comma that ends its sentence.
    at: /https?:\/\/[^\s[\]<>"]{0,1999}[^\s[\]<>".,:;!?)'、。」』）]/iy,
    link: true,
    write: (out, [address]) => link(out, address, address),
  },
  // [b]…[/b], <b>…</b>
  {
    at: /[[<](\/?)(b|strong|i|em|u|s|small|big)[\]>]/iy,
    write: (out, [, end, tag = ""]) => {
      const mark = ELEMENTS[tag.toLowerCase()];
      if (!mark) return;
      if (end) out.end(mark);
      else if (out.depth < DEEP) out.start(mark);
    },
  },
  { at: /[[<]br\s?\/?[\]>]/iy, write: (out) => out.newline() },
  // [expand=what it is called], and every other mark that stands around words.
  // The break after one is its own.
  {
    at: /\[expand=([^\]\n]{1,500})\]\n?/iy,
    write: (out, [, words = ""]) => {
      out.block();
      out.text(words);
      out.block();
    },
  },
  {
    at: /[[<]\/?(?:quote|expand|code|table|thead|tbody|tr|tn|hr|ul|ol|li|p|div|blockquote)(?:=[^\]>\n]{1,100})?[\]>]\n?/iy,
    write: (out) => out.block(),
  },
  {
    at: /[[<]\/?(?:spoilers?|nodtext|td|th|span)[\]>]/iy,
    write: (out) => out.text(" "),
  },
  // h4. A heading, h4#its-name. A heading
  {
    at: /h[1-6](?:#[\w-]{1,100})?\.[^\S\n]*([^\n]{1,1000})\n?/iy,
    line: true,
    write: (out, [, words = ""]) => {
      out.block();
      if (out.start("b")) {
        inline(out, words);
        out.end("b");
      }
      out.block();
    },
  },
  // * An entry of a list
  { at: /\*{1,10}[^\S\n]+/y, line: true, write: (out) => out.block() },
  {
    at: /&(?:lt|gt|amp|quot);/y,
    write: (out, [entity]) => out.text(ENTITIES[entity] ?? entity),
  },
];

function link(out: ReturnType<typeof writer>, words: string, address: string) {
  const began = out.start("link", address);
  inline(out, words, true);
  if (began) out.end("link");
}

/** Read DText into `out`: each mark where it stands, and the letters between as they are. */
function inline(out: ReturnType<typeof writer>, written: string, inLink = false) {
  let at = 0;
  let plain = 0;
  const flush = () => {
    if (at > plain) out.text(written.slice(plain, at));
  };
  while (at < written.length && !out.full) {
    // Only these begin a mark: the rest is passed over at once.
    if (!/["[{<&h*]/i.test(written[at] as string)) {
      at += 1;
      continue;
    }
    const begins = at === 0 || written[at - 1] === "\n";
    let found: RegExpExecArray | null = null;
    for (const { at: mark, line, link: isLink, write } of DTEXT) {
      if ((line && !begins) || (isLink && inLink)) continue;
      mark.lastIndex = at;
      found = mark.exec(written);
      if (!found) continue;
      flush();
      write(out, found);
      break;
    }
    if (found) {
      at += found[0].length;
      plain = at;
    } else at += 1;
  }
  flush();
}

/** DText, as an artist's commentary is written, as nodes for the page; null where it has no words. */
export function fromDtext(written: string): Node[] | null {
  const out = writer();
  inline(out, written.slice(0, READ).replace(/\r\n?/g, "\n"));
  return out.done();
}
