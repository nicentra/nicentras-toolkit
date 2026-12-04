// A site as the app names it: a host name, which covers the hosts below it.

const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const HOST_NAME = new RegExp(`^${LABEL}(?:\\.${LABEL})*$`);
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/**
 * The site a typed name or a pasted address stands for, as the app writes a
 * site: the host in small letters, without `www.` and without a dot at its
 * end. None where it is no host name.
 */
export function siteOf(typed: string): string | null {
  const text = typed.trim();
  if (!text) return null;
  let host: string;
  try {
    host = new URL(text.includes("://") ? text : `http://${text}`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\.$/, "").replace(/^www\./, "");
  return host.length <= 253 && HOST_NAME.test(host) ? host : null;
}

/** Whether a host, or a cookie's domain (`.example.com`), is the site or below it. */
export function isOfSite(host: string, site: string): boolean {
  const name = host.replace(/^\./, "").toLowerCase();
  return name === site || name.endsWith(`.${site}`);
}

/**
 * The match patterns of the site and every host below it: what the extension
 * asks leave to read for, and reads the cookies and the open tabs of.
 * `*.example.com` covers `example.com` itself.
 */
export function originsFor(site: string): string[] {
  return IPV4.test(site) ? [`*://${site}/*`] : [`*://*.${site}/*`];
}
