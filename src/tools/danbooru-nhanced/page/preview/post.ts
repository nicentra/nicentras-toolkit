// A post as the preview reads it from Danbooru's API, and the user script's
// rules about it: which file is shown, what kind it is, where its source
// links to, in which batches posts are asked for, and which are loaded ahead.
import type { ImageQuality } from "../../settings";

/** The fields the preview asks for (`only=`), as the script names them. */
export const POST_FIELDS = [
  "id",
  "score",
  "up_score",
  "down_score",
  "fav_count",
  "rating",
  "file_ext",
  "large_file_url",
  "file_url",
  "image_width",
  "image_height",
  "tag_string_artist",
  "tag_string_copyright",
  "tag_string_character",
  "tag_string_general",
  "tag_string_meta",
  "source",
  "pixiv_id",
  // The picture's text (#111): its notes, and the artist's words.
  "notes[x,y,width,height,body,is_active]",
  "artist_commentary[original_title,original_description,translated_title,translated_description]",
].join(",");

/** A note: its place on the original picture, in its pixels, and its words, HTML as somebody wrote it. */
export type Note = {
  x: number;
  y: number;
  width: number;
  height: number;
  body: string;
};

/** The artist's words to a post, in DText: translated, or as they were written. */
export type Commentary = { translated: boolean; title: string; text: string };

/** A post, with the fields the preview asks for. A file's address may be missing. */
export type Post = {
  id: number;
  score: number;
  up_score: number;
  down_score: number;
  fav_count: number;
  rating: string;
  file_ext: string;
  large_file_url?: string;
  file_url?: string;
  image_width: number;
  image_height: number;
  tag_string_artist: string;
  tag_string_copyright: string;
  tag_string_character: string;
  tag_string_general: string;
  tag_string_meta: string;
  source: string;
  pixiv_id: number | null;
  /** Its active notes, in Danbooru's order. */
  notes: Note[];
  /** Null where the artist said nothing. */
  commentary: Commentary | null;
};

/** The tags' categories, in the order the tags panel shows them. */
export const TAG_CATEGORIES = [
  { key: "artist", label: "Artist" },
  { key: "copyright", label: "Copyright" },
  { key: "character", label: "Character" },
  { key: "general", label: "General" },
  { key: "meta", label: "Meta" },
] as const;

export type TagCategory = (typeof TAG_CATEGORIES)[number]["key"];

/** Danbooru answers small `id:` batches much faster than large ones. */
export const BATCH_SIZE = 40;

const VIDEO_EXTS = new Set(["mp4", "webm", "zip"]);
const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif"]);

/** How wide Danbooru makes a sample. */
export const SAMPLE_WIDTH = 850;

const number = (value: unknown, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const address = (value: unknown) =>
  typeof value === "string" && value ? value : undefined;

/** The notes of a post that are active and have a place and words; none where the field is missing. */
function readNotes(value: unknown): Note[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const note = item as Record<string, unknown>;
    const [x, y, width, height] = [note.x, note.y, note.width, note.height].map(
      (part) => number(part, Number.NaN),
    ) as [number, number, number, number];
    const body = text(note.body);
    const placed = [x, y, width, height].every(Number.isFinite);
    return note.is_active === true && placed && width > 0 && height > 0 && body.trim()
      ? { x, y, width, height, body }
      : [];
  });
}

/**
 * The artist's words: the translated title and text where either is there,
 * and for the one that is not, the original.
 */
function readCommentary(value: unknown): Commentary | null {
  if (typeof value !== "object" || value === null) return null;
  const said = value as Record<string, unknown>;
  const of = (name: string) => text(said[name]).trim();
  const title = of("translated_title");
  const description = of("translated_description");
  const words = {
    translated: title !== "" || description !== "",
    title: title || of("original_title"),
    text: description || of("original_description"),
  };
  return words.title || words.text ? words : null;
}

/**
 * A post as the API answered it, each field as the preview takes it; null
 * where the answer is no post (no id).
 */
export function readPost(value: unknown): Post | null {
  if (typeof value !== "object" || value === null) return null;
  const post = value as Record<string, unknown>;
  if (typeof post.id !== "number" || !Number.isInteger(post.id)) return null;
  return {
    id: post.id,
    score: number(post.score),
    up_score: number(post.up_score),
    down_score: number(post.down_score),
    fav_count: number(post.fav_count),
    rating: text(post.rating),
    file_ext: text(post.file_ext),
    large_file_url: address(post.large_file_url),
    file_url: address(post.file_url),
    image_width: number(post.image_width),
    image_height: number(post.image_height),
    tag_string_artist: text(post.tag_string_artist),
    tag_string_copyright: text(post.tag_string_copyright),
    tag_string_character: text(post.tag_string_character),
    tag_string_general: text(post.tag_string_general),
    tag_string_meta: text(post.tag_string_meta),
    source: text(post.source),
    pixiv_id: typeof post.pixiv_id === "number" ? post.pixiv_id : null,
    notes: readNotes(post.notes),
    commentary: readCommentary(post.artist_commentary),
  };
}

/** The posts of a list the API answered, passing over what is no post. */
export const readPosts = (value: unknown): Post[] =>
  Array.isArray(value) ? value.flatMap((item) => readPost(item) ?? []) : [];

/** The post's tags of a category, as Danbooru writes them (with `_`). */
export const tagsOf = (post: Post, category: TagCategory): string[] =>
  post[`tag_string_${category}`].split(" ").filter(Boolean);

/** What the preview can show of a post: a picture, a video, nothing it can play, or no file. */
export type MediaKind = "image" | "video" | "unsupported" | "missing";

export function mediaKind(post: Post): MediaKind {
  if (!post.large_file_url && !post.file_url) return "missing";
  if (VIDEO_EXTS.has(post.file_ext)) return "video";
  if (IMAGE_EXTS.has(post.file_ext)) return "image";
  return "unsupported";
}

/**
 * The picture to load for a post shown `displayWidth` wide: the sample, or
 * the original where the post moves (a GIF, an animated PNG), where the
 * sample would be stretched (wider than 15 % over its 850), or where the
 * settings say always.
 */
export function imageUrl(
  post: Post,
  displayWidth: number,
  quality: ImageQuality,
): string | undefined {
  const animated =
    post.file_ext === "gif" ||
    /\banimated\b|\banimated_png\b/.test(post.tag_string_meta);
  const sampleTooSmall = displayWidth > SAMPLE_WIDTH * 1.15;
  if (post.file_url && (animated || sampleTooSmall || quality === "original"))
    return post.file_url;
  return post.large_file_url ?? post.file_url;
}

/**
 * Where the post's source links to: its address, where it is one, and for
 * a picture of pixiv's (`pximg.net`), which pixiv refuses without its own
 * page as the referrer, the artwork's page. Null where there is none.
 */
export function sourceUrl(post: Post | undefined): string | null {
  const source = (post?.source ?? "").trim();
  if (post?.pixiv_id && /(^|\.)pximg\.net\//i.test(source.replace(/^https?:\/\//i, "")))
    return `https://www.pixiv.net/artworks/${post.pixiv_id}`;
  return /^https?:\/\/\S+$/i.test(source) ? source : null;
}

/**
 * The batches to ask for, of `ids` not `asked` yet: those closest to the one
 * at `center` first, each id once, `BATCH_SIZE` a batch.
 */
export function batches(
  ids: readonly number[],
  center: number,
  asked: ReadonlySet<number> | ReadonlyMap<number, unknown>,
): number[][] {
  const ordered = ids
    .map((id, at) => [id, Math.abs(at - center)] as const)
    .sort((a, b) => a[1] - b[1])
    .map(([id]) => id);
  const missing = [...new Set(ordered.filter((id) => !asked.has(id)))];
  const out: number[][] = [];
  for (let at = 0; at < missing.length; at += BATCH_SIZE)
    out.push(missing.slice(at, at + BATCH_SIZE));
  return out;
}

/** At most this many videos are loaded ahead. */
export const VIDEOS_AHEAD = 2;

/**
 * What is loaded ahead around the post at `index` of `list` (posts not read
 * yet are undefined): the pictures of `range` posts each way, the shown one
 * among them, and of the videos there the two nearest, the next before the
 * previous at the same distance.
 */
export function preloadPlan(
  list: readonly (Post | undefined)[],
  index: number,
  range: number,
): { images: Post[]; videos: Post[] } {
  const images = new Map<number, Post>();
  const videos = new Map<number, Post>();
  const current = list[index];
  if (current && mediaKind(current) === "image") images.set(current.id, current);
  for (let distance = 1; distance <= range; distance++) {
    for (const at of [index + distance, index - distance]) {
      const post = list[at];
      if (!post) continue;
      const kind = mediaKind(post);
      if (kind === "image") images.set(post.id, post);
      else if (kind === "video" && videos.size < VIDEOS_AHEAD)
        videos.set(post.id, post);
    }
  }
  return { images: [...images.values()], videos: [...videos.values()] };
}
