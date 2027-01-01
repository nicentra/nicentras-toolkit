import { describe, expect, it } from "vitest";
import {
  batches,
  imageUrl,
  mediaKind,
  type Post,
  preloadPlan,
  readPost,
  readPosts,
  sourceUrl,
} from "./post";

const SAMPLE = "https://cdn.donmai.us/sample/ab/cd/sample-abcd.jpg";
const ORIGINAL = "https://cdn.donmai.us/original/ab/cd/abcd.jpg";

function post(id: number, more: Partial<Post> = {}): Post {
  return {
    id,
    score: 0,
    up_score: 0,
    down_score: 0,
    fav_count: 0,
    rating: "g",
    file_ext: "jpg",
    large_file_url: SAMPLE,
    file_url: ORIGINAL,
    image_width: 2000,
    image_height: 3000,
    tag_string_artist: "",
    tag_string_copyright: "",
    tag_string_character: "",
    tag_string_general: "",
    tag_string_meta: "",
    source: "",
    pixiv_id: null,
    notes: [],
    commentary: null,
    ...more,
  };
}

describe("the picture the preview loads", () => {
  it("is the sample where it is shown no wider than 15 % over the sample's 850", () => {
    expect(imageUrl(post(1), 977, "auto")).toBe(SAMPLE);
    expect(imageUrl(post(1), 978, "auto")).toBe(ORIGINAL);
  });

  it("is the original always where the settings say so", () => {
    expect(imageUrl(post(1), 300, "original")).toBe(ORIGINAL);
  });

  it("is the original of a picture that moves, which the sample would stand still", () => {
    expect(imageUrl(post(1, { file_ext: "gif" }), 300, "auto")).toBe(ORIGINAL);
    expect(
      imageUrl(post(1, { tag_string_meta: "animated_png highres" }), 300, "auto"),
    ).toBe(ORIGINAL);
    expect(imageUrl(post(1, { tag_string_meta: "animated" }), 300, "auto")).toBe(
      ORIGINAL,
    );
    expect(
      imageUrl(post(1, { tag_string_meta: "not_animated_really" }), 300, "auto"),
    ).toBe(SAMPLE);
  });

  it("is whichever file there is, where the post has one only", () => {
    expect(imageUrl(post(1, { large_file_url: undefined }), 300, "auto")).toBe(
      ORIGINAL,
    );
    expect(imageUrl(post(1, { file_url: undefined }), 2000, "original")).toBe(SAMPLE);
  });
});

describe("what kind a post is to the preview", () => {
  it("is a video, a picture, or what it cannot play, by the file's extension", () => {
    for (const ext of ["mp4", "webm", "zip"])
      expect(mediaKind(post(1, { file_ext: ext }))).toBe("video");
    for (const ext of ["jpg", "jpeg", "png", "gif", "webp", "avif"])
      expect(mediaKind(post(1, { file_ext: ext }))).toBe("image");
    expect(mediaKind(post(1, { file_ext: "swf" }))).toBe("unsupported");
  });

  it("is missing where the post has no file the account may see", () => {
    expect(mediaKind(post(1, { large_file_url: undefined, file_url: undefined }))).toBe(
      "missing",
    );
  });
});

describe("the source's link", () => {
  it("is the artwork's page for a picture of pixiv's, which pixiv serves only to its own pages", () => {
    const source =
      "https://i.pximg.net/img-original/img/2024/01/01/00/55/14/114754491_p3.jpg";
    expect(sourceUrl(post(1, { source, pixiv_id: 114754491 }))).toBe(
      "https://www.pixiv.net/artworks/114754491",
    );
    expect(
      sourceUrl(post(1, { source: source.replace("https://", ""), pixiv_id: 5 })),
    ).toBe("https://www.pixiv.net/artworks/5");
  });

  it("is the source itself where pixiv gave no id, or where it only looks like pixiv's", () => {
    const pximg = "https://i.pximg.net/img-original/img/1_p0.jpg";
    expect(sourceUrl(post(1, { source: pximg }))).toBe(pximg);
    const lookalike = "https://example.com/pximg.net/1_p0.jpg";
    expect(sourceUrl(post(1, { source: lookalike, pixiv_id: 1 }))).toBe(lookalike);
    expect(sourceUrl(post(1, { source: " https://x.com/a/status/1 " }))).toBe(
      "https://x.com/a/status/1",
    );
  });

  it("is none where the source is no address", () => {
    expect(sourceUrl(post(1, { source: "" }))).toBeNull();
    expect(sourceUrl(post(1, { source: "Scanned from a book" }))).toBeNull();
    expect(sourceUrl(post(1, { source: "https://a.example/with space" }))).toBeNull();
    expect(sourceUrl(post(1, { source: "ftp://a.example/file" }))).toBeNull();
    expect(sourceUrl(undefined)).toBeNull();
  });
});

describe("the batches the posts are asked for in", () => {
  it("start with those closest to the post shown, the one before ahead of the one after", () => {
    expect(batches([10, 20, 30, 40, 50], 2, new Set())).toEqual([[30, 20, 40, 10, 50]]);
  });

  it("leave out what was asked already, and ask for a post once", () => {
    expect(batches([10, 20, 30, 20], 0, new Set([30]))).toEqual([[10, 20]]);
    expect(
      batches(
        [10, 20],
        0,
        new Map([
          [10, null],
          [20, null],
        ]),
      ),
    ).toEqual([]);
  });

  it("are forty posts each", () => {
    const ids = Array.from({ length: 85 }, (_, at) => at + 1);

    const asked = batches(ids, 0, new Set());

    expect(asked.map((batch) => batch.length)).toEqual([40, 40, 5]);
    expect(asked.flat()).toEqual(ids);
  });
});

describe("what is loaded ahead", () => {
  const pictures = [1, 2, 3, 4, 5, 6, 7].map((id) => post(id));

  it("is the pictures of the range each way, the one shown among them", () => {
    const { images } = preloadPlan(pictures, 3, 2);

    expect(images.map((image) => image.id)).toEqual([4, 5, 3, 6, 2]);
  });

  it("is the picture shown alone where the range is 0, and stops at the list's ends", () => {
    expect(preloadPlan(pictures, 3, 0).images.map((image) => image.id)).toEqual([4]);
    expect(preloadPlan(pictures, 0, 3).images.map((image) => image.id)).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it("is two videos at most, the nearest, and never the video shown", () => {
    const video = (id: number) => post(id, { file_ext: "mp4" });
    const list = [video(1), video(2), video(3), post(4), video(5), video(6)];

    const { images, videos } = preloadPlan(list, 2, 5);

    expect(videos.map((ahead) => ahead.id)).toEqual([2, 5]);
    expect(images.map((ahead) => ahead.id)).toEqual([4]);
  });

  it("passes over the posts not read yet", () => {
    const { images } = preloadPlan([post(1), undefined, post(3)], 1, 1);

    expect(images.map((image) => image.id)).toEqual([3, 1]);
  });
});

describe("a post as the API answered it", () => {
  it("is taken with what it lacks as nothing, and refused without an id", () => {
    expect(readPost({ id: 5, file_ext: "png", pixiv_id: "1" })).toMatchObject({
      id: 5,
      file_ext: "png",
      score: 0,
      tag_string_general: "",
      file_url: undefined,
      pixiv_id: null,
    });
    expect(readPost({ score: 3 })).toBeNull();
    expect(
      readPosts([{ id: 1 }, "post", null, { id: 2.5 }]).map((read) => read.id),
    ).toEqual([1]);
    expect(readPosts({ id: 1 })).toEqual([]);
  });
});
