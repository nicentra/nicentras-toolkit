// Made-up works of the stand-in pixiv, and what pixiv answers of one: the
// work (`/ajax/illust/<id>`), its images (`/pages`) and a ugoira's frames
// (`ugoira_meta`), in the shapes seen (#95's brief, `pixiv-real/`), with only
// what the tool reads; and where pixiv's pictures are on `i.pximg.net`. It
// imports nothing, as the browser tests' Node reads it as it is.

/** A made-up work of pixiv's, and its artist. */
export type PixivWork = {
  id: number;
  title: string;
  userId: string;
  userName: string;
  /** The size of each of its images: one of 1600 by 1200 where nothing is said. */
  images?: readonly (readonly [width: number, height: number])[];
  /** How long each frame of a ugoira is shown, in ms, where it is one. */
  frames?: readonly number[];
  /** pixiv's `xRestrict`: 1 is R-18, 2 R-18G. */
  xRestrict?: number;
  /** pixiv's `aiType`: 2 is made by an AI. */
  aiType?: number;
  /** Its tags, each with its translation where it has one. */
  tags?: readonly (readonly [tag: string, translation?: string])[];
  /** How many accounts bookmarked it. */
  bookmarkCount?: number;
  /** pixiv gives none of its files, as where the account may not see it. */
  hidden?: boolean;
};

/** The source of the stand-in Danbooru's post 1001. */
export const PIXIV_WORK: PixivWork = {
  id: 9001,
  title: "A made-up lighthouse",
  userId: "70000001",
  userName: "Made-up Painter",
};

/** Another work, by another artist, which the first work's page links to. */
export const PIXIV_OTHER_WORK: PixivWork = {
  id: 9002,
  title: "A made-up harbour",
  userId: "70000002",
  userName: "Made-up Sketcher",
};

const PAINTER = { userId: "70000001", userName: "Made-up Painter" };
const SKETCHER = { userId: "70000002", userName: "Made-up Sketcher" };

/** The pages of the followed feed: works of one image and of several, and a ugoira. */
export const PIXIV_FEED: readonly (readonly PixivWork[])[] = [
  [
    {
      id: 9101,
      title: "Morning over the made-up hills",
      ...PAINTER,
      images: [[1600, 1000]],
      tags: [["風景", "scenery"], ["山", "mountain"], ["朝"]],
      bookmarkCount: 5359,
    },
    {
      id: 9102,
      title: "Studies of a harbour",
      ...SKETCHER,
      images: [
        [1000, 1400],
        [1600, 900],
        [800, 6000],
        [1200, 1200],
        [1100, 1500],
      ],
      tags: [
        ["オリジナル", "original"],
        ["海", "sea"],
        ["風景", "scenery"],
        ["習作", "study"],
        ["港町/灯台", "port town / lighthouse"],
        ["Harbour", "harbour"],
        ["夕焼け"],
        ["水彩風", "watercolour style"],
        ["空と海と船 #3?"],
        ["オリジナル1000users入り", "original work with 1000+ bookmarks"],
      ],
      bookmarkCount: 812,
    },
    {
      id: 9103,
      title: "A windmill that turns",
      ...PAINTER,
      images: [[600, 400]],
      frames: [80, 80, 80, 80],
      tags: [["うごイラ", "ugoira"]],
      bookmarkCount: 77,
    },
    {
      id: 9104,
      title:
        "A tall tower, and a title that goes on for longer than any bar has room for it",
      ...SKETCHER,
      images: [[900, 1600]],
      xRestrict: 1,
      aiType: 2,
      tags: [["塔", "tower"]],
    },
  ],
  [
    { id: 9201, title: "The second page's first", ...PAINTER, images: [[1400, 1000]] },
    {
      id: 9202,
      title: "The second page's last",
      ...SKETCHER,
      images: [
        [1000, 1300],
        [1300, 1000],
      ],
    },
  ],
];

/** `count` made-up works of one image, numbered from `from` down, as a feed lists them. */
export const pixivWorks = (from: number, count: number): PixivWork[] =>
  Array.from({ length: count }, (_, at) => ({
    id: from - at,
    title: `Made-up work ${from - at}`,
    ...(at % 2 ? SKETCHER : PAINTER),
  }));

/** The size of each of a work's images. */
export const imagesOf = (work: PixivWork) => work.images ?? [[1600, 1200] as const];

/** pixiv's picture server. */
const FILES = "https://i.pximg.net";

/** An image of a work, as its files are named: a ugoira's has no number. */
const named = (work: PixivWork, page: number) =>
  `img/${work.id}${work.frames ? "" : `_p${page}`}`;

/** The thumbnail a list shows of a work: a square cut from its first image. */
export const pixivThumbnail = (work: PixivWork) =>
  `${FILES}/c/250x250_80_a2/custom-thumb/${named(work, 0)}_custom1200.jpg`;

/** An image of 1200 pixels at most, pixiv's `regular`. */
export const pixivPicture = (work: PixivWork, page = 0) =>
  `${FILES}/img-master/${named(work, page)}_master1200.jpg`;

/** The files of a work's image, null where pixiv gives none. */
function urlsOf(work: PixivWork, page: number) {
  const file = (path: string) => (work.hidden ? null : `${FILES}/${path}`);
  const image = named(work, page);
  return {
    thumb_mini: file(`c/128x128/img-master/${image}_square1200.jpg`),
    small: file(`c/540x540_70/img-master/${image}_master1200.jpg`),
    regular: work.hidden ? null : pixivPicture(work, page),
    original: file(`img-original/${image}${work.frames ? "_ugoira0" : ""}.png`),
  };
}

/**
 * The work as `/ajax/illust/<id>` gives it, with its bookmark where it has
 * one, and its tags' translations where it is asked in English (`lang=en`)
 * alone, as measured.
 */
export function illustAnswer(
  work: PixivWork,
  bookmarkData: { id: string; private: boolean } | null,
  { english = false } = {},
) {
  const [width, height] = imagesOf(work)[0] ?? [1, 1];
  const { thumb_mini, ...urls } = urlsOf(work, 0);
  return {
    illustId: String(work.id),
    illustTitle: work.title,
    id: String(work.id),
    title: work.title,
    illustType: work.frames ? 2 : 0,
    xRestrict: work.xRestrict ?? 0,
    aiType: work.aiType ?? 1,
    pageCount: imagesOf(work).length,
    width,
    height,
    userId: work.userId,
    userName: work.userName,
    urls: {
      mini: thumb_mini,
      thumb: work.hidden ? null : pixivThumbnail(work),
      ...urls,
    },
    tags: {
      authorId: work.userId,
      isLocked: false,
      tags: (work.tags ?? []).map(([tag, translation]) => ({
        tag,
        locked: true,
        ...(english && translation ? { translation: { en: translation } } : {}),
      })),
    },
    bookmarkCount: work.bookmarkCount ?? 10,
    isBookmarkable: true,
    bookmarkData,
  };
}

/** The work's images as `/ajax/illust/<id>/pages` gives them. */
export const pagesAnswer = (work: PixivWork) =>
  imagesOf(work).map(([width, height], page) => ({
    urls: urlsOf(work, page),
    width,
    height,
  }));

/** The name of a ugoira's frame in its zip. */
export const pixivFrame = (at: number) => `${String(at).padStart(6, "0")}.png`;

/** A ugoira's frames as `/ajax/illust/<id>/ugoira_meta` gives them. */
export const ugoiraAnswer = (work: PixivWork) => ({
  src: `${FILES}/img-zip-ugoira/img/${work.id}_ugoira600x600.zip`,
  originalSrc: `${FILES}/img-zip-ugoira/img/${work.id}_ugoira1920x1080.zip`,
  mime_type: "image/png",
  frames: (work.frames ?? []).map((delay, at) => ({ file: pixivFrame(at), delay })),
});
