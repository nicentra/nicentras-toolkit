// A zip of stored files, as pixiv packs a ugoira's frames: for the unit
// tests and the browser tests' stand-in alike, so it imports nothing.

/** The CRC-32 of `bytes`, which a zip says of each of its files. */
function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

/** What a test makes otherwise than pixiv does. */
export type ZipOptions = { method?: number; flags?: number; comment?: string };

export function zipOf(
  files: readonly (readonly [name: string, bytes: Uint8Array])[],
  { method = 0, flags = 0, comment = "" }: ZipOptions = {},
): Uint8Array<ArrayBuffer> {
  const text = new TextEncoder();
  const parts: Uint8Array[] = [];
  const entries: Uint8Array[] = [];
  let at = 0;
  for (const [name, bytes] of files) {
    const title = text.encode(name);
    const sums = [crc32(bytes), bytes.length, bytes.length];
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, flags, true);
    local.setUint16(8, method, true);
    sums.forEach((value, index) => local.setUint32(14 + index * 4, value, true));
    local.setUint16(26, title.length, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, flags, true);
    entry.setUint16(10, method, true);
    sums.forEach((value, index) => entry.setUint32(16 + index * 4, value, true));
    entry.setUint16(28, title.length, true);
    entry.setUint32(42, at, true);
    parts.push(new Uint8Array(local.buffer), title, bytes);
    entries.push(new Uint8Array(entry.buffer), title);
    at += 30 + title.length + bytes.length;
  }
  const size = entries.reduce((sum, { length }) => sum + length, 0);
  const note = text.encode(comment);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, at, true);
  end.setUint16(20, note.length, true);
  const all = [...parts, ...entries, new Uint8Array(end.buffer), note];
  const zip = new Uint8Array(all.reduce((sum, { length }) => sum + length, 0));
  let to = 0;
  for (const part of all) {
    zip.set(part, to);
    to += part.length;
  }
  return zip;
}
