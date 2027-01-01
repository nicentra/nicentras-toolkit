// The proxy every Firefox of the tests goes through (`startFirefox`): stand-ins
// on this machine at a real site's address, and nothing of the internet.
//
// A content script runs only on its site's own address, over HTTPS, so a test
// of one needs `https://danbooru.donmai.us/` to reach a stand-in. Firefox asks
// the proxy for a tunnel to the site (`CONNECT danbooru.donmai.us:443`), and the
// proxy ends the tunnel's TLS itself, with a certificate made for the stand-ins'
// hosts when the tests start, and hands each request to the host's stand-in.
// Firefox takes that certificate because the tests' WebDriver session accepts
// any (`acceptInsecureCerts`). Every other host is refused.
//
// A stand-in at a plain `http://` address that is not this machine's, as a
// server of the owner's at home has one, is there by that address. Firefox
// treats such a one otherwise than it does `127.0.0.1`.
//
// Firefox sends nothing for `localhost` and `127.0.0.1` through a proxy (unless
// `network.proxy.allow_hijacking_localhost` is set, which it is not), so the
// stand-ins there are reached as they always were.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSecureContext, type SecureContext, TLSSocket } from "node:tls";
import { promisify } from "node:util";

/**
 * The stand-ins at real addresses, by host: what answers a request for
 * `https://<host>/…`. A test of a site adds its host here
 * (`startFirefox({ sites: { "danbooru.donmai.us": danbooru.answer } })`). One
 * over plain HTTP is there by its origin (`"http://nas.example:9091"`).
 */
export type Sites = Record<string, RequestListener>;

export type Proxy = {
  /** The port it listens on, at 127.0.0.1. */
  port: number;
  /** Every request it refused, as `host:port`, for a test to see what was tried. */
  refused: string[];
  close: () => Promise<void>;
};

/** Start the proxy on 127.0.0.1, with the stand-ins of `sites`. */
export async function startProxy(sites: Sites): Promise<Proxy> {
  const hosts = Object.keys(sites).filter((site) => !site.startsWith("http://"));
  const tls = hosts.length ? await certificateFor(hosts) : null;
  const refused: string[] = [];
  const tunnels = new Set<Socket>();

  // The requests that came through a tunnel, once its TLS is ended, by the
  // host they name.
  const answer = createServer((request, response) => {
    const host = (request.headers.host ?? "").replace(/:443$/, "");
    const site = Object.hasOwn(sites, host) ? sites[host] : undefined;
    if (!site) {
      response.writeHead(421, { "Content-Type": "text/plain" });
      response.end(`No stand-in for ${host}.`);
      return;
    }
    site(request, response);
  });

  // A request for a plain http:// address is no tunnel: it names it whole.
  const proxy = createServer((request, response) => {
    const asked = request.url ?? "";
    const { origin, pathname, search } = new URL(asked, "http://nowhere.example");
    const site = Object.hasOwn(sites, origin) ? sites[origin] : undefined;
    if (site) {
      request.url = pathname + search;
      site(request, response);
      return;
    }
    refused.push(asked);
    response.writeHead(403, { "Content-Type": "text/plain" });
    response.end("The tests' proxy reaches only their stand-ins.");
  });
  proxy.on("connect", (request, socket: Socket, head: Buffer) => {
    const asked = request.url ?? "";
    const [host = "", port] = asked.split(":");
    if (!tls || port !== "443" || !Object.hasOwn(sites, host)) {
      refused.push(asked);
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    tunnels.add(socket);
    socket.on("close", () => tunnels.delete(socket));
    socket.on("error", () => socket.destroy());
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n", () => {
      if (head.length) socket.unshift(head);
      const secure = new TLSSocket(socket, { isServer: true, secureContext: tls });
      secure.on("error", () => secure.destroy());
      answer.emit("connection", secure);
    });
  });

  await new Promise<void>((resolve) =>
    proxy.listen({ port: 0, host: "127.0.0.1" }, resolve),
  );
  const { port } = proxy.address() as AddressInfo;
  return {
    port,
    refused,
    close: async () => {
      for (const socket of tunnels) socket.destroy();
      answer.closeAllConnections();
      proxy.closeAllConnections();
      await new Promise<void>((resolve) => proxy.close(() => resolve()));
    },
  };
}

/**
 * What has Firefox go through the proxy for every address but its own
 * machine's, and never around it.
 */
export function proxyPreferences(
  port: number,
): Record<string, string | number | boolean> {
  return {
    "network.proxy.type": 1,
    "network.proxy.http": "127.0.0.1",
    "network.proxy.http_port": port,
    "network.proxy.ssl": "127.0.0.1",
    "network.proxy.ssl_port": port,
    "network.proxy.share_proxy_settings": false,
    // A proxy that refuses is no reason to go to the internet directly.
    "network.proxy.failover_direct": false,
  };
}

/**
 * A key and a certificate for `hosts`, made with `openssl` for this run and
 * kept in memory alone: none is ever committed, a private key in the
 * repository being what a secret scanner looks for. Node cannot make an
 * X.509 certificate by itself, and `openssl` is on every machine the tests
 * run on (Git for Windows has it, and so does CI's Ubuntu).
 */
async function certificateFor(hosts: string[]): Promise<SecureContext> {
  const folder = await mkdtemp(join(tmpdir(), "toolkit-stand-ins-"));
  const key = join(folder, "key.pem");
  const cert = join(folder, "cert.pem");
  try {
    await promisify(execFile)("openssl", [
      "req",
      "-x509",
      "-newkey",
      "ec",
      "-pkeyopt",
      "ec_paramgen_curve:prime256v1",
      "-nodes",
      "-keyout",
      key,
      "-out",
      cert,
      "-days",
      "2",
      "-subj",
      "/CN=The stand-ins of the browser tests",
      "-addext",
      `subjectAltName=${hosts.map((host) => `DNS:${host}`).join(",")}`,
    ]);
    return createSecureContext({
      key: await readFile(key),
      cert: await readFile(cert),
    });
  } catch (error) {
    throw new Error("openssl could not make the stand-ins' certificate.", {
      cause: error,
    });
  } finally {
    // Both are in memory now, and nowhere on the disk.
    await rm(folder, { recursive: true, force: true });
  }
}
