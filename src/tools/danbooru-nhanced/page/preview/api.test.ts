import { describe, expect, it } from "vitest";
import { postsPage, showDanbooru } from "../../../../test/danbooru";
import { stubDanbooru } from "../../../../test/danbooru-fetch";
import { api, DanbooruError } from "./api";

describe("asking Danbooru from its page", () => {
  it("sends the site's cookies, and the page's token with a write only", async () => {
    showDanbooru(postsPage({ csrfToken: "the page's token" }));
    const { asked } = stubDanbooru();

    await api("/posts.json", { params: { tags: "id:1001", limit: 1 } });
    await api("/favorites.json", { method: "POST", params: { post_id: 1001 } });

    expect(
      asked.map(({ method, url, token, credentials }) => ({
        method,
        url: url.href,
        token,
        credentials,
      })),
    ).toEqual([
      {
        method: "GET",
        url: `${location.origin}/posts.json?tags=id%3A1001&limit=1`,
        token: null,
        credentials: "same-origin",
      },
      {
        method: "POST",
        url: `${location.origin}/favorites.json?post_id=1001`,
        token: "the page's token",
        credentials: "same-origin",
      },
    ]);
  });

  it("gives back what the site answered, and nothing for 204", async () => {
    showDanbooru(postsPage());
    stubDanbooru();

    await expect(
      api("/posts/1001.json", { params: { only: "id,rating" } }),
    ).resolves.toEqual({
      id: 1001,
      rating: "g",
    });
    await expect(api("/favorites/1001.json", { method: "DELETE" })).resolves.toBeNull();
  });

  it("says what the site said where it refused", async () => {
    showDanbooru(postsPage());
    stubDanbooru({
      refuse: {
        match: () => true,
        status: 422,
        message: "Can't verify CSRF token authenticity.",
      },
    });

    const refused = api("/posts/1001/votes.json", {
      method: "POST",
      params: { score: 1 },
    });

    await expect(refused).rejects.toThrow(DanbooruError);
    await expect(refused).rejects.toThrow("Can't verify CSRF token authenticity.");
  });
});
