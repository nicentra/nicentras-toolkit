import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  galleryPage,
  GALLERY,
  LIST_VIEWS,
  newsPage,
  OUTDATED,
  searchPage,
  type StandInGallery,
  UPDATED,
  WITHOUT,
} from "../../../test/e-hentai";
import { showPage } from "../../../test/show-page";
import { noteSent, SENT } from "../sent";
import { installMarks, sentMark } from "./marks";

/** The title of a gallery, which the mark stands before, as it reads with it. */
const before = ({ title }: StandInGallery) => {
  const words = [...document.querySelectorAll(".glink, #gn")].find(
    (one) => one.textContent === title,
  );
  const element = words?.closest("a") ?? words;
  return element?.previousElementSibling?.textContent ?? null;
};

/** Every mark of the page. */
const marks = () =>
  [...document.querySelectorAll(".nexh-mark")].map((mark) => mark.textContent);

const shownMarks = (count: number) =>
  vi.waitFor(() => expect(marks()).toHaveLength(count));

describe("the marks of a list", () => {
  it.each(LIST_VIEWS)(
    "stand before the titles of the galleries that were sent, in the view %s",
    async (view) => {
      await noteSent(String(UPDATED.gid));
      await noteSent("42");
      showPage(searchPage({ view }));

      expect(installMarks()).toBe(true);

      await shownMarks(1);
      expect(before(UPDATED)).toBe("Sent today");
    },
  );

  it("are no part of the titles' links", async () => {
    await noteSent(String(UPDATED.gid));
    showPage(searchPage());
    installMarks();
    await shownMarks(1);

    expect(screen.getByText("Sent today").closest("a")).toBeNull();
    expect(
      [...document.querySelectorAll(".glink")].map((title) => title.textContent),
    ).toContain(UPDATED.title);
  });

  it("come, change and go as what was sent does, in this tab or another", async () => {
    showPage(searchPage());
    installMarks();
    await noteSent(String(WITHOUT.gid));
    await shownMarks(1);
    expect(before(WITHOUT)).toBe("Sent today");

    await noteSent(String(WITHOUT.gid), Date.now() - 86_400_000);
    await vi.waitFor(() => expect(before(WITHOUT)).toBe("Sent yesterday"));
    expect(marks()).toHaveLength(1);

    await SENT.forget();
    await shownMarks(0);
  });

  it("are read again where the browser shows the page again, as Back does", async () => {
    showPage(searchPage());
    installMarks();
    await noteSent(String(OUTDATED.gid));
    await shownMarks(1);
    // While the page was put away, it heard of nothing.
    document.querySelector(".nexh-mark")?.remove();
    const get = vi.spyOn(SENT, "get");
    const shownAgain = (persisted: boolean) =>
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));

    shownAgain(false);
    expect(get).not.toHaveBeenCalled();
    shownAgain(true);
    expect(get).toHaveBeenCalled();
  });
});

describe("the mark of a gallery's own page", () => {
  const show = ({ gid, token }: StandInGallery, path = `/g/${gid}/${token}/`) => {
    vi.stubGlobal("location", new URL(path, "https://e-hentai.org"));
  };

  it("stands beside its title", async () => {
    await noteSent(String(GALLERY.gid));
    show(GALLERY);
    showPage(galleryPage());

    expect(installMarks()).toBe(true);

    await shownMarks(1);
    expect(before(GALLERY)).toBe("Sent today");
  });

  it("is that of the gallery the address names, and there is none on another page", () => {
    vi.stubGlobal("location", new URL("https://e-hentai.org/news.php"));
    showPage(newsPage());

    expect(installMarks()).toBe(false);
  });
});

describe("when a gallery was sent", () => {
  const now = new Date(2027, 0, 1, 15, 30);
  const words = (...at: [number, number, number, number, number]) =>
    sentMark({ at: new Date(...at).getTime() }, now).words;

  it("is said by the days of the calendar, and past a week by the day", () => {
    expect(words(2027, 0, 1, 0, 5)).toBe("Sent today");
    expect(words(2026, 11, 31, 23, 55)).toBe("Sent yesterday");
    expect(words(2026, 11, 30, 23, 55)).toBe("Sent 2 days ago");
    expect(words(2026, 11, 26, 0, 0)).toBe("Sent 6 days ago");
    expect(words(2026, 11, 25, 23, 59)).toBe("Sent on 2026-12-25");
    // A clock that was put back since.
    expect(words(2027, 0, 2, 9, 0)).toBe("Sent today");
  });

  it("is said to the minute in the mark's tip", () => {
    expect(sentMark({ at: new Date(2026, 11, 31, 9, 5).getTime() }, now).tip).toBe(
      "Sent to Transmission on 2026-12-31 at 09:05",
    );
  });
});
