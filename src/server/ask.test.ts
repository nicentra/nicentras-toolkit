import { expect, it, vi } from "vitest";
import { askServer } from "./ask";
import { Failure } from "./failure";

/** A made-up key, which nothing may say. */
const KEY = "a made up key";

/** Put `answer` in place of `fetch`, and ask a server at an address of its own. */
async function asked(answer: () => Response | Promise<Response>, form?: FormData) {
  const fetched = vi.fn(async (..._asked: [string, RequestInit]) => answer());
  vi.stubGlobal("fetch", fetched);
  const said = await askServer({
    name: "The server",
    url: "http://nas.example:8080/below/",
    path: "/api/thing?of=it",
    headers: { Authorization: `Bearer ${KEY}` },
    form,
  }).catch((error: unknown) => error);
  const [address, init] = fetched.mock.calls[0] ?? [];
  return { said, address, init };
}

it("asks below the address the owner gave, with the key and nothing of the browser's", async () => {
  const { said, address, init } = await asked(
    () => new Response("its words", { status: 409 }),
  );

  expect(said).toEqual({ status: 409, text: "its words" });
  expect(address).toBe("http://nas.example:8080/below/api/thing?of=it");
  expect(init).toMatchObject({
    headers: { Authorization: `Bearer ${KEY}` },
    credentials: "omit",
    redirect: "manual",
  });
  expect(init?.method ?? "GET").toBe("GET");
});

it("posts a form", async () => {
  const form = new FormData();

  const { init } = await asked(() => new Response(""), form);

  expect(init).toMatchObject({ method: "POST", body: form });
});

it.each([
  [
    "nothing answers",
    () => Promise.reject(new TypeError("NetworkError")),
    "Could not reach The server.",
  ],
  [
    "it takes too long",
    () => Promise.reject(new DOMException("timed out", "TimeoutError")),
    "Timed out waiting for The server.",
  ],
  [
    "it leads on to another address, which the key is not for",
    () =>
      new Response(null, { status: 302, headers: { Location: "https://x.example" } }),
    "The address leads on to another one. Give the one it leads to.",
  ],
])("says that %s, and neither the address nor the key", async (_, answer, words) => {
  const { said } = await asked(answer);

  expect(said).toEqual(new Failure(words));
});
