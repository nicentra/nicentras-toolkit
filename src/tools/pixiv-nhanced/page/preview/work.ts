// A work as the preview shows it, read from what pixiv answers in its page
// (seen, 2027-01-01, signed out; `pixiv-real/` of #95's brief):
//
// - `/ajax/illust/<id>`: its title, its artist, what it is (`illustType`: 0
//   an illustration, 1 a manga, 2 a ugoira, pixiv's animation), whom it is
//   for (`xRestrict`: 1 is R-18, 2 R-18G), whether an AI made it (`aiType`
//   2), how many images it has, the first one's size and its files (`urls`,
//   each null for what the account may not see), its bookmarks and its tags.
//   It is asked in English (`lang=en`) whichever language the page is in:
//   pixiv gives a tag's translation then alone, where it has one, and nothing
//   else of it that is read here differs (measured against `lang=ja`, what a
//   Japanese page gets).
// - `/ajax/illust/<id>/pages`: each of its images, its size and its files.
// - `/ajax/illust/<id>/ugoira_meta`: a ugoira's frames, a zip of pictures, at
//   most 600 pixels (`src`) or larger (`originalSrc`), and how long each is
//   shown.
//
// Whatever is not of that form is passed over: a file's address is taken
// only over https.
import type { ImageQuality } from "../../settings";
import type { Asker } from "../api";

/** An image of a work: its files, each null where pixiv gives none, and its size. */
export type Picture = {
  /** A small square cut from it, as a thumbnail. */
  thumb: string | null;
  /** The picture whose longer side is 1200 at most. */
  regular: string | null;
  original: string | null;
  width: number;
  height: number;
};

/** A tag, in the artist's words, and in English where pixiv has a translation that says more. */
export type Tag = { name: string; translation: string | null };

export type Artwork = {
  id: string;
  title: string;
  userId: string;
  userName: string;
  ugoira: boolean;
  /** Whom it is for: 0 everybody, 1 R-18, 2 R-18G. */
  restrict: 0 | 1 | 2;
  ai: boolean;
  /** How many images it has. */
  count: number;
  /** Whether the account bookmarked it, and how many accounts did. */
  bookmarked: boolean;
  bookmarks: number;
  tags: Tag[];
  /** Its first image, which pixiv gives with the work. */
  first: Picture;
};

/** A ugoira's frames: the zip's two sizes, the pictures' type, and each frame's file and time. */
export type Ugoira = {
  src: string;
  originalSrc: string | null;
  type: string;
  frames: { file: string; delay: number }[];
};

type Fields = Record<string, unknown>;

const fields = (value: unknown): Fields =>
  typeof value === "object" && value !== null ? (value as Fields) : {};
const text = (value: unknown) => (typeof value === "string" ? value : "");
const count = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
const address = (value: unknown) =>
  typeof value === "string" && value.startsWith("https://") ? value : null;

/** A work of pixiv's answer, or null where it is none. */
export function artworkOf(answer: unknown): Artwork | null {
  const body = fields(answer);
  const id = text(body.id);
  const userId = text(body.userId);
  if (!id || !userId) return null;
  const urls = fields(body.urls);
  const { tags } = fields(body.tags);
  return {
    id,
    title: text(body.title),
    userId,
    userName: text(body.userName),
    ugoira: body.illustType === 2,
    restrict: body.xRestrict === 1 || body.xRestrict === 2 ? body.xRestrict : 0,
    ai: body.aiType === 2,
    count: Math.max(1, count(body.pageCount)),
    bookmarked: !!body.bookmarkData && typeof body.bookmarkData === "object",
    bookmarks: count(body.bookmarkCount),
    tags: (Array.isArray(tags) ? tags : []).flatMap((value) => {
      const tag = fields(value);
      const name = text(tag.tag);
      const english = text(fields(tag.translation).en).trim();
      // One that says the tag again says nothing.
      const again = english.toLowerCase() === name.trim().toLowerCase();
      return name ? [{ name, translation: again ? null : english || null }] : [];
    }),
    first: {
      thumb: address(urls.thumb),
      regular: address(urls.regular),
      original: address(urls.original),
      width: count(body.width),
      height: count(body.height),
    },
  };
}

/** A work's images of pixiv's answer, or null where it is none. */
export function picturesOf(answer: unknown): Picture[] | null {
  if (!Array.isArray(answer) || !answer.length) return null;
  return answer.map((value) => {
    const page = fields(value);
    const urls = fields(page.urls);
    return {
      thumb: address(urls.thumb_mini),
      regular: address(urls.regular),
      original: address(urls.original),
      width: count(page.width),
      height: count(page.height),
    };
  });
}

/** A ugoira's frames of pixiv's answer, or null where it is none. */
export function ugoiraOf(answer: unknown): Ugoira | null {
  const body = fields(answer);
  const src = address(body.src);
  const frames = (Array.isArray(body.frames) ? body.frames : []).flatMap((value) => {
    const frame = fields(value);
    const file = text(frame.file);
    return file ? [{ file, delay: count(frame.delay) }] : [];
  });
  if (!src || !frames.length) return null;
  return {
    src,
    originalSrc: address(body.originalSrc),
    type: text(body.mime_type) || "image/jpeg",
    frames,
  };
}

export const readArtwork = async (asker: Asker, id: string) =>
  artworkOf(await asker.get(`/ajax/illust/${id}?lang=en`));
export const readPictures = async (asker: Asker, id: string) =>
  picturesOf(await asker.get(`/ajax/illust/${id}/pages`));
export const readUgoira = async (asker: Asker, id: string) =>
  ugoiraOf(await asker.get(`/ajax/illust/${id}/ugoira_meta`));

/** The longer side of pixiv's `regular` picture, and of a ugoira's smaller frames. */
const REGULAR = 1200;
const UGOIRA = 600;

/** How much larger than a file its frame may be before the larger file is worth loading. */
const STRETCH = 1.15;

/** Whether `frame`, as it is on screen, wants more detail than a file of `side` pixels has. */
const wantsMore = (
  frame: { width: number; height: number },
  side: number,
  quality: ImageQuality,
) => quality === "original" || Math.max(frame.width, frame.height) > side * STRETCH;

/** Whether an image is shown by its original, once that has loaded, in a frame of this size. */
export const wantsOriginal = (
  frame: { width: number; height: number },
  quality: ImageQuality,
) => wantsMore(frame, REGULAR, quality);

/** The zip a ugoira is played from, in a frame of this size. */
export const zipOf = (
  ugoira: Ugoira,
  frame: { width: number; height: number },
  quality: ImageQuality,
): string =>
  ugoira.originalSrc && wantsMore(frame, UGOIRA, quality)
    ? ugoira.originalSrc
    : ugoira.src;

/** The places of a list to load ahead around `index`, the nearest first, the next before the previous. */
export function around(index: number, length: number, range: number): number[] {
  const places: number[] = [];
  for (let distance = 1; distance <= range; distance++) {
    if (index + distance < length) places.push(index + distance);
    if (index - distance >= 0) places.push(index - distance);
  }
  return places;
}
