// The files of a zip, as pixiv packs a ugoira's frames: stored as they are,
// not compressed (seen, 2027-01-01: method 0, no flags). The zip stays a
// `Blob`, and each file is a part of it, so that nothing is copied. Whatever
// else a zip may hold fails, in words.

/** Why a zip could not be read, in words that go on from "can't be played: ". */
export class ZipError extends Error {}

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const LOCAL = 0x04034b50;
/** The end's own size, and the longest comment after it. */
const END_SIZE = 22;
const COMMENT = 0xffff;

const unreadable = () => new ZipError("its file could not be read");

const view = async (blob: Blob) => new DataView(await blob.arrayBuffer());

/** Each file of `zip`, by its name. */
export async function filesOf(zip: Blob): Promise<Map<string, Blob>> {
  // The end of the list of files is at the zip's end, before a comment.
  const tail = await view(zip.slice(Math.max(0, zip.size - END_SIZE - COMMENT)));
  let end = tail.byteLength - END_SIZE;
  while (end >= 0 && tail.getUint32(end, true) !== END) end--;
  if (end < 0) throw unreadable();
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);

  const list = await view(zip.slice(start, start + size));
  const files = new Map<string, Blob>();
  const names = new TextDecoder();
  try {
    let at = 0;
    for (let index = 0; index < count; index++) {
      if (list.getUint32(at, true) !== ENTRY) throw unreadable();
      const flags = list.getUint16(at + 8, true);
      const method = list.getUint16(at + 10, true);
      const length = list.getUint32(at + 24, true);
      const nameLength = list.getUint16(at + 28, true);
      const extra = list.getUint16(at + 30, true);
      const comment = list.getUint16(at + 32, true);
      const local = list.getUint32(at + 42, true);
      const name = names.decode(
        new Uint8Array(list.buffer, list.byteOffset + at + 46, nameLength),
      );
      if (method !== 0 || flags & 1)
        throw new ZipError("its frames are packed in a way the extension cannot read");
      // The file begins after its own head, whose name and extra are measured there.
      const head = await view(zip.slice(local, local + 30));
      if (head.getUint32(0, true) !== LOCAL) throw unreadable();
      const from = local + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      if (from + length > zip.size) throw unreadable();
      files.set(name, zip.slice(from, from + length));
      at += 46 + nameLength + extra + comment;
    }
  } catch (error) {
    // Read past the zip's end: it is cut short, or no zip.
    throw error instanceof RangeError ? unreadable() : error;
  }
  return files;
}
