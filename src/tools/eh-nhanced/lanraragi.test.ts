import { describe, expect, it, vi } from "vitest";
import { fakeLanraragi } from "../../test/fake-lanraragi";
import { ARCHIVES } from "../../test/lanraragi";
import { askArchives, galleriesOf, readerAddress } from "./lanraragi";

const URL_OF_IT = "http://library.example:3000";
/** A made-up key, with a letter that is no byte of its own. */
const KEY = "a made up kéy";

const A = { gid: "1234567", token: "0a1b2c3d4e" };
const B = { gid: "1300001", token: "4d5e6f7081" };
const NAME = "Some title [GID 1300001 GT 4d5e6f7081]";

describe("the galleries of an archive", () => {
  it.each([
    "source:e-hentai.org/g/1234567/0a1b2c3d4e",
    "source:exhentai.org/g/1234567/0a1b2c3d4e",
    "source:https://e-hentai.org/g/1234567/0a1b2c3d4e/",
    "source:https://exhentai.org/g/1234567/0a1b2c3d4e",
    "artist:someone, source:e-hentai.org/g/1234567/0a1b2c3d4e, language:english",
    "artist:someone,source: e-hentai.org/g/1234567/0a1b2c3d4e/",
  ])("is told by its tag, in %j", (tags) => {
    expect(galleriesOf({ tags, filename: "x" })).toEqual([A]);
  });

  it("is told by the name the tool gives a torrent, where no tag tells it", () => {
    expect(galleriesOf({ tags: "", filename: NAME })).toEqual([B]);
    expect(galleriesOf({ filename: `${NAME}.zip` })).toEqual([B]);
    expect(
      galleriesOf({ tags: "source:example.org/g/1234567/0a1b2c3d4e", filename: NAME }),
    ).toEqual([B]);
  });

  it("is its tag's where both tell one", () => {
    expect(
      galleriesOf({ tags: "source:e-hentai.org/g/1234567/0a1b2c3d4e", filename: NAME }),
    ).toEqual([A]);
  });

  it("are two where it has two tags, and one where both are of the same", () => {
    const tag = "source:e-hentai.org/g/1234567/0a1b2c3d4e";
    expect(
      galleriesOf({ tags: `${tag}, source:exhentai.org/g/1300001/4d5e6f7081` }),
    ).toEqual([A, B]);
    expect(
      galleriesOf({
        tags: `${tag}, source:https://exhentai.org/g/1234567/0a1b2c3d4e/`,
      }),
    ).toEqual([A]);
  });

  it.each([
    ["no tag and no name", {}],
    ["empty ones", { tags: "", filename: "" }],
    ["another site", { tags: "source:example.org/g/1234567/0a1b2c3d4e" }],
    [
      "a site that only ends like the site",
      { tags: "source:not-e-hentai.org/g/1234567/0a1b2c3d4e" },
    ],
    [
      "a page that is no gallery",
      { tags: "source:e-hentai.org/s/0a1b2c3d4e/1234567-1" },
    ],
    ["a token too short", { tags: "source:e-hentai.org/g/1234567/0a1b2c" }],
    ["a tag of another name", { tags: "e-hentai.org/g/1234567/0a1b2c3d4e" }],
    ["what is no text", { tags: 7, filename: null }],
  ])("are none in %s", (_, archive) => {
    expect(galleriesOf(archive)).toEqual([]);
  });
});

describe("LANraragi asked for its archives", () => {
  it("lists them, asked without cookies and without a key where there is none", async () => {
    const lanraragi = fakeLanraragi(URL_OF_IT);

    const listed = await askArchives({ url: `${URL_OF_IT}/`, apiKey: "" });

    expect(listed.map(({ arcid }) => arcid)).toEqual(
      ARCHIVES.map(({ arcid }) => arcid),
    );
    expect(lanraragi.arrived).toEqual([{ path: "/api/archives", authorization: null }]);
    expect(lanraragi.requests[0]?.init).toMatchObject({
      credentials: "omit",
      redirect: "manual",
    });
  });

  it("is given its key in base64, in the header and nowhere else", async () => {
    const lanraragi = fakeLanraragi(URL_OF_IT, { apiKey: KEY });

    await expect(askArchives({ url: URL_OF_IT, apiKey: KEY })).resolves.toHaveLength(
      ARCHIVES.length,
    );

    const [{ address, init } = { address: "", init: {} }] = lanraragi.requests;
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer YSBtYWRlIHVwIGvDqXk=",
    );
    expect(address).toBe(`${URL_OF_IT}/api/archives`);
    expect(init.body).toBeUndefined();
  });

  it("is asked below the path it is at, and so is its reader", async () => {
    const lanraragi = fakeLanraragi(`${URL_OF_IT}/comics`);

    await askArchives({ url: `${URL_OF_IT}/comics/`, apiKey: "" });

    expect(lanraragi.arrived).toHaveLength(1);
    expect(readerAddress(`${URL_OF_IT}/comics/`, "0".repeat(40))).toBe(
      `${URL_OF_IT}/comics/reader?id=${"0".repeat(40)}`,
    );
    expect(readerAddress(`${URL_OF_IT}/?x=1#y`, "ab")).toBe(
      `${URL_OF_IT}/reader?id=ab`,
    );
  });

  const answers = (response: () => Response | Promise<Response>) =>
    vi.stubGlobal("fetch", async () => response());

  it.each<[string, string, () => Response | Promise<Response>, string]>([
    [
      "no key where it wants one",
      "",
      () => new Response("{}", { status: 401 }),
      "LANraragi asks for its API key, which is in its settings, under Security.",
    ],
    [
      "a key that is not its own",
      KEY,
      () => new Response("{}", { status: 401 }),
      "LANraragi refused the API key.",
    ],
    [
      "an error of its own",
      KEY,
      () => new Response("", { status: 502 }),
      "LANraragi responded with HTTP 502.",
    ],
    [
      "another address",
      KEY,
      () => new Response(null, { status: 302, headers: { Location: "/login" } }),
      "The address leads on to another one. Give the one it leads to.",
    ],
    [
      "a page",
      KEY,
      () => new Response("<html>"),
      "What answers at this address is not LANraragi.",
    ],
    [
      "something else",
      KEY,
      () => new Response('{"archives":[]}'),
      "What answers at this address is not LANraragi.",
    ],
    [
      "nothing",
      KEY,
      () => Promise.reject(new TypeError(`NetworkError at ${URL_OF_IT}`)),
      "Could not reach LANraragi.",
    ],
    [
      "nothing in time",
      KEY,
      () => Promise.reject(new DOMException("timed out", "TimeoutError")),
      "Timed out waiting for LANraragi.",
    ],
  ])(
    "says so where there is %s, without the address or the key",
    async (_, apiKey, response, words) => {
      answers(response);

      await expect(askArchives({ url: URL_OF_IT, apiKey })).rejects.toThrow(
        expect.objectContaining({ name: "Failure", message: words }),
      );
    },
  );
});
