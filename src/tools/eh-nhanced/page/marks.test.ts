import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { promised } from "../../../test/browser";
import {
  galleryPage,
  GALLERY,
  LIST_VIEWS,
  LONG,
  newsPage,
  OUTDATED,
  searchPage,
  SINGLE,
  type StandInGallery,
  UPDATED,
  WITHOUT,
} from "../../../test/e-hentai";
import { showPage } from "../../../test/show-page";
import { type Known, LIBRARY, VERSIONS } from "../library";
import { noteSent, SENT } from "../sent";
import { installMarks, newerMark, sentMark } from "./marks";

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

describe("the marks of the library", () => {
  const gid = (gallery: StandInGallery) => String(gallery.gid);
  const POSTED = Date.UTC(2026, 7, 2, 9, 12);

  /** The background script, which knows `known` of the galleries it is asked about. */
  function background(known: Known[], opened: string | null = null) {
    const answers = {
      known: () => known,
      openArchive: () => opened,
    };
    const asked = vi.fn<(message: { ask: keyof typeof answers }) => void>();
    vi.spyOn(promised.runtime, "sendMessage").mockImplementation(async (sent) => {
      const message = sent as { ask: keyof typeof answers };
      asked(message);
      return answers[message.ask]();
    });
    return { asked, known };
  }

  const click = (element: Element, byHand: boolean) => {
    const event = new MouseEvent("click", { bubbles: true });
    Object.defineProperty(event, "isTrusted", { value: byHand });
    element.dispatchEvent(event);
  };

  it.each(LIST_VIEWS)(
    "are the first that is true of each gallery, in the view %s",
    async (view) => {
      for (const gallery of [GALLERY, UPDATED, WITHOUT]) await noteSent(gid(gallery));
      background([
        { gid: gid(GALLERY), mark: "have" },
        { gid: gid(UPDATED), mark: "newer", posted: POSTED },
      ]);
      showPage(searchPage({ view }));

      installMarks();

      await shownMarks(3);
      await vi.waitFor(() => expect(before(GALLERY)).toBe("In your library"));
      expect(before(UPDATED)).toBe("Newer than yours");
      expect(before(WITHOUT)).toBe("Sent today");
    },
  );

  it("ask for the page's galleries by their numbers and tokens alone", async () => {
    const { asked } = background([]);
    showPage(searchPage());

    installMarks();

    expect(asked).toHaveBeenCalledExactlyOnceWith({
      tool: "eh-nhanced",
      ask: "known",
      galleries: [GALLERY, UPDATED, WITHOUT, OUTDATED, LONG, SINGLE].map((gallery) => ({
        gid: gid(gallery),
        token: gallery.token,
      })),
    });
  });

  it("are asked for again once the library, or a version of a gallery shown, has changed", async () => {
    const { asked, known } = background([]);
    showPage(searchPage());
    installMarks();
    await new Promise((resolve) => setTimeout(resolve));
    known.push({ gid: gid(WITHOUT), mark: "have" });

    await LIBRARY.set({ at: 1, total: 0, told: 0, archives: [] });
    await vi.waitFor(() => expect(before(WITHOUT)).toBe("In your library"));
    expect(asked).toHaveBeenCalledTimes(2);

    known.push({ gid: gid(UPDATED), mark: "newer", posted: null });
    await VERSIONS.set(new Map([[gid(UPDATED), { first: "1", posted: null, at: 1 }]]));
    await vi.waitFor(() => expect(before(UPDATED)).toBe("Newer than yours"));
  });

  it("open the archive by a click of the owner's, and by none of the page's", async () => {
    const { asked } = background([{ gid: gid(GALLERY), mark: "have" }]);
    showPage(searchPage());
    installMarks();
    const mark = await screen.findByRole("button", { name: "In your library" });
    expect(mark).toHaveAttribute("title", "Open it in LANraragi");
    asked.mockClear();

    click(mark, false);
    expect(asked).not.toHaveBeenCalled();

    click(mark, true);
    expect(asked).toHaveBeenCalledExactlyOnceWith({
      tool: "eh-nhanced",
      ask: "openArchive",
      gid: gid(GALLERY),
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("say why an archive was not opened", async () => {
    background([{ gid: gid(GALLERY), mark: "have" }], "It is not there any more.");
    showPage(searchPage());
    installMarks();

    click(await screen.findByRole("button", { name: "In your library" }), true);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "It is not there any more.",
    );
  });

  it("say on a gallery's own page which version the library has", async () => {
    background([{ gid: gid(UPDATED), mark: "newer", posted: POSTED }]);
    vi.stubGlobal(
      "location",
      new URL(`https://e-hentai.org/g/${UPDATED.gid}/${UPDATED.token}/`),
    );
    showPage(galleryPage({ gallery: UPDATED }));

    installMarks();

    await shownMarks(1);
    expect(before(UPDATED)).toBe(
      "Newer than yours: you have the version of 2026-08-02",
    );
  });

  it("say which version in the list as a tip, and nothing of a day that is not known", () => {
    expect(newerMark(POSTED, false)).toMatchObject({
      words: "Newer than yours",
      tip: "In LANraragi you have the version of 2026-08-02",
    });
    expect(newerMark(null, true)).toMatchObject({
      words: "Newer than yours",
      tip: "In LANraragi you have an earlier version of it",
    });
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
