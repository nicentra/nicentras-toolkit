import { describe, expect, it } from "vitest";
import { zipOf } from "../../../../test/zip";
import { filesOf, ZipError } from "./zip";

const bytes = (text: string) => new TextEncoder().encode(text);
const FILES = [
  ["000000.jpg", bytes("the first frame")],
  ["000001.jpg", bytes("the second")],
] as const;
const read = async (files: Map<string, Blob>) =>
  Object.fromEntries(
    await Promise.all(
      [...files].map(async ([name, file]) => [name, await file.text()] as const),
    ),
  );

describe("a ugoira's zip", () => {
  it("gives each frame by its name", async () => {
    expect(await read(await filesOf(new Blob([zipOf(FILES)])))).toEqual({
      "000000.jpg": "the first frame",
      "000001.jpg": "the second",
    });
  });

  it("is read past a comment at its end", async () => {
    const files = await filesOf(new Blob([zipOf(FILES, { comment: "by pixiv" })]));
    expect([...files.keys()]).toEqual(["000000.jpg", "000001.jpg"]);
  });

  it("fails in words where its frames are compressed or locked", async () => {
    for (const options of [{ method: 8 }, { flags: 1 }])
      await expect(filesOf(new Blob([zipOf(FILES, options)]))).rejects.toThrow(
        new ZipError("its frames are packed in a way the extension cannot read"),
      );
  });

  it("fails in words where it is cut short, or is no zip", async () => {
    const whole = zipOf(FILES);
    const cut = new Uint8Array([...whole.slice(0, 20), ...whole.slice(60)]);
    for (const file of [
      whole.slice(0, -30),
      cut,
      bytes("<html>403 Forbidden</html>"),
      bytes(""),
    ])
      await expect(filesOf(new Blob([file]))).rejects.toThrow(
        new ZipError("its file could not be read"),
      );
  });
});
