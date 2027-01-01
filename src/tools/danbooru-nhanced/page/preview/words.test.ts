import { describe, expect, it } from "vitest";
import { fromDtext, fromHtml } from "./words";

/** The nodes as markup, in an element of their own. */
function markup(nodes: Node[] | null): string | null {
  if (!nodes) return null;
  const holder = document.createElement("div");
  holder.append(...nodes);
  return holder.innerHTML;
}
const html = (body: string) => markup(fromHtml(body));
const dtext = (written: string) => markup(fromDtext(written));

const A = 'target="_blank" rel="noopener noreferrer"';

describe("a note's HTML", () => {
  it("keeps what is said about the letters, and no style", () => {
    expect(
      html(
        '<div style="color:black; font-size: 300%" class="x" id="y"><strong>Whoa</strong> <em onclick="alert(1)">so</em> <u>big</u>, <strike>small</strike></div>',
      ),
    ).toBe("<b>Whoa</b> <i>so</i> <u>big</u>, <s>small</s>");
    expect(html("<small>psst</small> <big>HEY</big>")).toBe(
      '<small>psst</small> <span class="dbx-lb-large">HEY</span>',
    );
  });

  it("breaks the lines where Danbooru does, with none at the ends and one empty at most", () => {
    expect(html("<div>One</div><div>Two</div>")).toBe("One<br>Two");
    expect(html("<center>One</center><center>Two</center>")).toBe("One<br>Two");
    expect(html("<p>One</p>\n\n\n\n<p>Two</p><br>")).toBe("One<br><br>Two");
    expect(html("One\nTwo<br/>Three")).toBe("One<br>Two<br>Three");
    expect(html("<h4>Sign</h4>Open")).toBe("<b>Sign</b><br>Open");
  });

  it("says everything else as its text", () => {
    expect(html("<tn>a pun</tn><code>x &lt; y</code>")).toBe("a pun<br>x &lt; y");
    expect(html("<ruby><rb>Harbour</rb><rt>port</rt></ruby>")).toBe("Harbour (port)");
  });

  it("links by http and https alone, in a new tab, one of Danbooru's own among them", () => {
    expect(
      html('<a href="https://painter.example/a?b=1" title="no" onclick="x()">a</a>'),
    ).toBe(`<a href="https://painter.example/a?b=1" ${A}>a</a>`);
    expect(html('<a href="/posts/1">that one</a>')).toBe(
      `<a href="https://danbooru.donmai.us/posts/1" ${A}>that one</a>`,
    );
    for (const address of [
      "javascript&#58;alert(1)",
      " java\nscript&#58;alert(1)",
      "data:text/html,x",
      "#place",
      "",
    ])
      expect(html(`<a href="${address}">a</a>`)).toBe("a");
  });

  it("lets nothing through that would run, load or cover the page", () => {
    expect(html("<script>alert(1)</script>Hello")).toBe("Hello");
    expect(html('<img src="x" onerror="alert(1)">Hello')).toBe("Hello");
    expect(html('<svg onload="alert(1)"><text>Hi</text><script>x</script></svg>')).toBe(
      "Hi",
    );
    expect(
      html(
        '<style>*{display:none}</style><div style="position:fixed;inset:0">Hi</div>',
      ),
    ).toBe("Hi");
    expect(html("<noscript>Hi</noscript>")).toBeNull();
    expect(html('<a href="https://painter.example"><img src="x"></a>')).toBeNull();
    expect(html('<b title="</b><script>x</script>">Hi</b>')).toBe("<b>Hi</b>");
  });

  it("is cut where it is longer than anybody reads, however it is written", () => {
    const long = fromHtml("a".repeat(100_000));
    expect(long?.map((node) => node.textContent).join("")).toMatch(/^a{5000}…$/);
    const deep = html(`${"<b>".repeat(1000)}x`);
    expect((deep ?? "").length).toBeLessThan(1000);
    expect((html("<br>x".repeat(30_000)) ?? "").length).toBeLessThan(60_000);
  });

  it("is nothing where it has no words", () => {
    expect(fromHtml(" <br> <div></div>\n")).toBeNull();
  });
});

describe("an artist's DText", () => {
  it("draws bold, italic and the breaks of its lines", () => {
    expect(dtext("[b]At[/b] the [i]harbour[/i]\r\nby <b>me</b>[br]!")).toBe(
      "<b>At</b> the <i>harbour</i><br>by <b>me</b><br>!",
    );
    // One that is not closed, and one closed that was never begun.
    expect(dtext("[b]At[/i] last")).toBe("<b>At last</b>");
  });

  it("links in each way Danbooru writes one", () => {
    const link = (words: string) =>
      `<a href="https://painter.example/a" ${A}>${words}</a>`;
    for (const written of [
      '"here":[https://painter.example/a]',
      '"here":https://painter.example/a',
      "[here](https://painter.example/a)",
      "[https://painter.example/a](here)",
      "[url=https://painter.example/a]here[/url]",
      '<a href="https://painter.example/a">here</a>',
    ])
      expect(dtext(`See ${written}.`)).toBe(`See ${link("here")}.`);
    for (const written of [
      "https://painter.example/a",
      "<https://painter.example/a>",
      "[url]https://painter.example/a[/url]",
    ])
      expect(dtext(`See ${written}.`)).toBe(
        `See ${link("https://painter.example/a")}.`,
      );
    expect(dtext('"[b]here[/b]":[https://painter.example/a]')).toBe(
      link("<b>here</b>"),
    );
  });

  it("makes no link of an address that is none of the web's", () => {
    expect(dtext('"here":[javascript:alert(1)]')).toBe("here");
    expect(dtext("[url=data:text/html,x]here[/url]")).toBe("here");
  });

  it("leaves out every other mark, and keeps its words", () => {
    expect(
      dtext(
        "h4. News\n* one [[harbor (place)|]]\n* two [[lighthouse|light]]\n[quote]{{red_scarf}}[/quote]\n[expand=More]hidden[/expand] [spoilers]psst[/spoilers]",
      ),
    ).toBe(
      "<b>News</b><br>one harbor<br>two light<br>red_scarf<br>More<br>hidden<br>psst",
    );
    // What only looks like a mark is words.
    expect(dtext('5 * 3 [sic] "so" <3 a&b &lt;3')).toBe(
      '5 * 3 [sic] "so" &lt;3 a&amp;b &lt;3',
    );
  });

  it("writes HTML in it as its letters", () => {
    expect(dtext('<img src=x onerror="alert(1)"><script>x</script>')).toBe(
      '&lt;img src=x onerror="alert(1)"&gt;&lt;script&gt;x&lt;/script&gt;',
    );
  });

  it("is read in no time, whatever somebody wrote", () => {
    const began = performance.now();
    for (const bit of ['"', "[", "[[a", "http", '"a":[', "{{", "[url=a]", "[b]", "h1."])
      dtext(bit.repeat(Math.ceil(100_000 / bit.length)));
    expect(performance.now() - began).toBeLessThan(5000);
  });
});
