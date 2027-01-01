// The stand-ins' files, made in memory: a picture of one colour or a drawn
// one as a PNG, and a moment of sound as a WAV, which a `<video>` plays as it
// plays a video, so that the preview's videos are tried in Firefox without a
// video encoder.
import { crc32, deflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A chunk of a PNG: its length, its type and data, and their CRC. */
function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, crc]);
}

/** A PNG of rows of pixels, `row(y)` the red, green and blue of each. */
function pngOf(width: number, height: number, row: (y: number) => Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // 8 bits a channel, of red, green and blue; no interlacing.
  header.set([8, 2, 0, 0, 0], 8);
  // Each row starts with its filter, none.
  const pixels = Buffer.concat(
    Array.from({ length: height }, (_, y) => Buffer.concat([Buffer.alloc(1), row(y)])),
  );
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels, { level: 1 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A PNG of `width` by `height` pixels, all of the colour `rgb`. */
export function png(width: number, height: number, [r, g, b]: number[]): Buffer {
  const row = Buffer.alloc(width * 3);
  for (let x = 0; x < width; x++) row.set([r ?? 0, g ?? 0, b ?? 0], x * 3);
  return pngOf(width, height, () => row);
}

/** What is drawn: a landscape with a sun over hills, in colours of its own, and its number. */
export type Drawing = {
  /** The size it is drawn in, whatever the size of the file. */
  width: number;
  height: number;
  /** Its colours, in degrees around the circle. */
  hue: number;
  /** The digit drawn at its foot. */
  digit: number;
  /** How far the sun is on its way from the left to the right, 0 to 1. */
  sun?: number;
};

/** The strokes of each digit: top, upper left, upper right, middle, lower left, lower right, bottom. */
const DIGITS = [
  "1110111",
  "0010010",
  "1011101",
  "1011011",
  "0111010",
  "1101011",
  "1101111",
  "1010010",
  "1111111",
  "1111011",
];

/** Whether a stroke of `digit` is at `x`, `y` of a box 1 wide and 2 high. */
function strokeAt(digit: number, x: number, y: number): boolean {
  if (x < 0 || x > 1 || y < 0 || y > 2) return false;
  const has = (at: number) => DIGITS[digit % 10]?.[at] === "1";
  const across = [0, 3, 6].some(
    (at, line) => has(at) && Math.abs(y - (0.1 + line * 0.9)) < 0.1,
  );
  const upper = y < 1;
  return across || (x < 0.2 && has(upper ? 1 : 4)) || (x > 0.8 && has(upper ? 2 : 5));
}

/** Red, green and blue of a colour said by its hue, its saturation and its lightness. */
function rgbOf(hue: number, saturation: number, light: number): number[] {
  const spread = saturation * Math.min(light, 1 - light);
  return [0, 8, 4].map((at) => {
    const turn = (at + hue / 30) % 12;
    return Math.round(
      255 * (light - spread * Math.max(-1, Math.min(turn - 3, 9 - turn, 1))),
    );
  });
}

/** The colour of a drawing at a place in it. */
function colourAt({ width, height, hue, digit, sun = 0.7 }: Drawing) {
  const short = Math.min(width, height);
  const edge = short * 0.015;
  const mark = short * 0.09;
  const hill = (x: number, high: number, steep: number, from: number) =>
    height * high +
    short * steep * Math.sin((x / short) * 3 + from) +
    short * steep * 0.4 * Math.sin((x / short) * 7 + from * 2);
  return (x: number, y: number): number[] => {
    // A line around it, so that a cut picture is seen to be one.
    if (x < edge || y < edge || x > width - edge || y > height - edge)
      return rgbOf(hue, 0.5, 0.88);
    if (strokeAt(digit, (x - short * 0.08) / mark, (y - height) / mark + 2.9))
      return [255, 255, 255];
    if (y > hill(x, 0.82, 0.03, 1)) return rgbOf(hue + 150, 0.3, 0.2);
    if (y > hill(x, 0.68, 0.06, 4)) return rgbOf(hue + 140, 0.3, 0.32);
    if (Math.hypot(x - width * sun, y - height * 0.3) < short * 0.13)
      return rgbOf(45, 0.9, 0.82);
    // The sky in bands, as a tall picture shows how far down it one is.
    const band = Math.floor((y / height) * 16) / 16;
    return rgbOf(hue, 0.55, 0.35 + band * 0.45);
  };
}

/** A drawing as a PNG of `width` by `height` pixels: whole, or the square in its middle. */
export function drawn(
  drawing: Drawing,
  width: number,
  height: number,
  { square = false } = {},
): Buffer {
  const colour = colourAt(drawing);
  const short = Math.min(drawing.width, drawing.height);
  const [wide, high] = square ? [short, short] : [drawing.width, drawing.height];
  const left = (drawing.width - wide) / 2;
  const top = (drawing.height - high) / 2;
  return pngOf(width, height, (y) => {
    const row = Buffer.alloc(width * 3);
    for (let x = 0; x < width; x++)
      row.set(
        colour(left + ((x + 0.5) / width) * wide, top + ((y + 0.5) / height) * high),
        x * 3,
      );
    return row;
  });
}

/** A WAV of `seconds` of a quiet tone: 8 kHz, one channel, 8 bits. */
export function wav(seconds: number): Buffer {
  const rate = 8000;
  const samples = Buffer.alloc(Math.round(rate * seconds));
  for (let i = 0; i < samples.length; i++)
    samples[i] = 128 + Math.round(8 * Math.sin((2 * Math.PI * 440 * i) / rate));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "latin1");
  header.writeUInt32LE(36 + samples.length, 4);
  header.write("WAVEfmt ", 8, "latin1");
  header.writeUInt32LE(16, 16);
  // PCM, one channel, the rate, the bytes a second, a block, the bits.
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write("data", 36, "latin1");
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}
