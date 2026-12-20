// A site's page in the document of a unit test, as a tool's content script
// meets it: `src/test/<site>.ts` builds it after the real markup.

/**
 * Put the page `html` into the document, in place of what it held: its head,
 * and its body with its attributes, and no class on `<html>`. The body stays
 * the same element, which Testing Library's `screen` looks in.
 */
export function showPage(html: string): void {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const imported = (parent: Node) =>
    [...parent.childNodes].map((node) => document.importNode(node, true));
  document.head.replaceChildren(...imported(parsed.head));
  for (const name of document.body.getAttributeNames())
    document.body.removeAttribute(name);
  for (const { name, value } of parsed.body.attributes)
    document.body.setAttribute(name, value);
  document.body.replaceChildren(...imported(parsed.body));
  document.documentElement.className = "";
}
