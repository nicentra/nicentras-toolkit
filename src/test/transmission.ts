// A stand-in Transmission's RPC, as the unit tests' fake in place of `fetch`
// (`fakeTransmission`) and the browser tests' server on 127.0.0.1
// (`tests/e2e/transmission.ts`) answer: the 409 that hands out the session
// id, Basic authentication, and the protocol of its version, JSON-RPC 2.0
// from the RPC's version 6 (Transmission 4.1) and the old one with its
// kebab-case names before. It answers `session_get`, `torrent_add` and
// `torrent_rename_path`, and writes down what arrived.
import { vi } from "vitest";

/** What it is started with. */
export type TransmissionOptions = {
  /** What it says its version is. */
  version?: string;
  /** The version of its RPC, as its header says it: "6.0.0" speaks JSON-RPC 2.0. */
  rpcVersion?: string;
  /** Who signs in, where authentication is on. */
  username?: string;
  password?: string;
  /** Why it fails to rename a torrent, where it does. */
  renameFails?: string;
  /** How long it takes to answer `torrent_add`, in ms. */
  addAfter?: number;
};

/** A request as it arrived. */
export type RpcArrival = {
  authorization: string | null;
  sessionId: string | null;
  body: string;
};

/** A torrent as it was added: its contents, and the folder asked for. */
export type Added = { metainfo: string; downloadDir: string | null };

/** A torrent as it was renamed. */
export type Renamed = { ids: unknown; path: unknown; name: unknown };

export type TransmissionStandIn = {
  /** Every request, in the order it came. */
  arrived: RpcArrival[];
  added: Added[];
  renamed: Renamed[];
  /** The answer to a request: its status, its headers and its body. */
  answer(request: {
    header: (name: string) => string | null;
    body: string;
  }): Promise<{ status: number; headers: Record<string, string>; body: string }>;
};

const SESSION_ID = "the session id of the stand-in";

/** The name a torrent says it has: the `name` of its info, as Transmission reads it. */
function nameIn(metainfo: string): string {
  const text = new TextDecoder().decode(
    Uint8Array.from(atob(metainfo), (character) => character.charCodeAt(0)),
  );
  const match = /4:name(\d+):/.exec(text);
  if (!match) return "unnamed";
  const bytes = new TextEncoder().encode(text.slice(match.index + match[0].length));
  return new TextDecoder().decode(bytes.slice(0, Number(match[1])));
}

/** A stand-in Transmission with `options`. */
export function standInTransmission(
  options: TransmissionOptions = {},
): TransmissionStandIn {
  const {
    version = "4.1.0 (stand-in)",
    rpcVersion = "6.0.0",
    username,
    password,
    renameFails,
    addAfter = 0,
  } = options;
  const jsonrpc = Number.parseInt(rpcVersion, 10) >= 6;
  const arrived: RpcArrival[] = [];
  const added: Added[] = [];
  const renamed: Renamed[] = [];
  /** The torrents it has, by their contents, with their ids and names. */
  const torrents = new Map<string, { id: number; name: string }>();

  async function call(
    method: string,
    params: Record<string, unknown>,
  ): Promise<{ result: Record<string, unknown> } | { error: string }> {
    if (method === "session_get") return { result: { version } };
    if (method === "torrent_add") {
      await new Promise((resolve) => setTimeout(resolve, addAfter));
      const metainfo = String(params.metainfo);
      const dir = params.download_dir;
      added.push({ metainfo, downloadDir: typeof dir === "string" ? dir : null });
      const there = torrents.get(metainfo);
      if (there)
        return { result: { torrent_duplicate: { ...there, hashString: "0" } } };
      const torrent = { id: torrents.size + 1, name: nameIn(metainfo) };
      torrents.set(metainfo, torrent);
      return { result: { torrent_added: { ...torrent, hashString: "0" } } };
    }
    if (method === "torrent_rename_path") {
      if (renameFails) return { error: renameFails };
      renamed.push({ ids: params.ids, path: params.path, name: params.name });
      return { result: { id: 1, path: params.path, name: params.name } };
    }
    return { error: "method name not recognized" };
  }

  return {
    arrived,
    added,
    renamed,
    async answer({ header, body }) {
      arrived.push({
        authorization: header("Authorization"),
        sessionId: header("X-Transmission-Session-Id"),
        body,
      });
      const json = (status: number, value: unknown) => ({
        status,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      });
      // As Transmission does: who signs in first, then the session id.
      if (username !== undefined || password !== undefined) {
        const bytes = new TextEncoder().encode(`${username ?? ""}:${password ?? ""}`);
        const expected = `Basic ${btoa(String.fromCharCode(...bytes))}`;
        if (header("Authorization") !== expected)
          return {
            status: 401,
            headers: { "Content-Type": "text/html" },
            body: "<h1>401: Unauthorized</h1>",
          };
      }
      if (header("X-Transmission-Session-Id") !== SESSION_ID)
        return {
          status: 409,
          headers: {
            "X-Transmission-Session-Id": SESSION_ID,
            "X-Transmission-Rpc-Version": rpcVersion,
          },
          body: "<h1>409: Conflict</h1>",
        };

      let request: Record<string, unknown>;
      try {
        request = JSON.parse(body) as Record<string, unknown>;
      } catch {
        return json(200, { result: "invalid JSON" });
      }
      if (jsonrpc) {
        const { jsonrpc: given, method, params, id } = request;
        if (given !== "2.0" || typeof method !== "string")
          return json(200, {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32600, message: "Invalid Request" },
          });
        const done = await call(method, (params ?? {}) as Record<string, unknown>);
        return json(
          200,
          "result" in done
            ? { jsonrpc: "2.0", id, result: done.result }
            : {
                jsonrpc: "2.0",
                id,
                error: {
                  code: 1,
                  message: "error",
                  data: { error_string: done.error },
                },
              },
        );
      }
      const { method, arguments: args } = request;
      if (typeof method !== "string" || method.includes("_"))
        return json(200, { result: "method name not recognized" });
      const params = Object.fromEntries(
        Object.entries((args ?? {}) as Record<string, unknown>).map(([key, value]) => [
          key.replaceAll("-", "_"),
          value,
        ]),
      );
      const done = await call(method.replaceAll("-", "_"), params);
      if (!("result" in done)) return json(200, { result: done.error });
      return json(200, {
        result: "success",
        arguments: Object.fromEntries(
          Object.entries(done.result).map(([key, value]) => [
            key.replaceAll("_", "-"),
            value,
          ]),
        ),
      });
    },
  };
}

/**
 * Put a stand-in Transmission at `url` in place of `fetch` for the test.
 * What is asked of another address is `others`'s to answer, or refused as
 * by a network that has no such host.
 */
export function fakeTransmission(
  url: string,
  options: TransmissionOptions = {},
  others: (address: string, init: RequestInit) => Promise<Response> | Response = () => {
    throw new TypeError("NetworkError when attempting to fetch resource.");
  },
): TransmissionStandIn & { requests: { address: string; init: RequestInit }[] } {
  const transmission = standInTransmission(options);
  const requests: { address: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const address = String(input);
    requests.push({ address, init });
    if (address !== url) return others(address, init);
    const headers = new Headers(init.headers);
    const answered = await transmission.answer({
      header: (name) => headers.get(name),
      body: typeof init.body === "string" ? init.body : "",
    });
    return new Response(answered.body, {
      status: answered.status,
      headers: answered.headers,
    });
  });
  return Object.assign(transmission, { requests });
}
