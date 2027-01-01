import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { promised } from "../../../test/browser";
import {
  GALLERIES,
  galleryPage,
  newsPage,
  searchPage,
  torrentsPage,
} from "../../../test/e-hentai";
import { showPage } from "../../../test/show-page";
import * as settings from "../settings";
import { start } from "./main";

/** Show `html` at `path` of the site, as the content script meets it. */
function at(path: string, html: string) {
  history.replaceState(null, "", path);
  showPage(html);
}

const field = () => document.getElementById("f_search") as HTMLInputElement;
const form = () => field().form as HTMLFormElement;

describe("where the tool acts", () => {
  it("puts the builder's button left of the search's own, and the gear, on the search page", async () => {
    at("/?f_search=", searchPage());

    await start();

    const builder = screen.getByRole("button", { name: "Query Builder" });
    expect(builder.nextElementSibling).toHaveValue("Search");
    expect(
      screen.getByRole("button", { name: "EH nHanced settings" }),
    ).toBeInTheDocument();
    expect(document.documentElement).toHaveClass("nexh-ui");
  });

  it("shows the torrents' buttons and the gear on a gallery's torrents page, and reads nothing kept", async () => {
    const read = vi.spyOn(settings, "getAll");
    at("/gallerytorrents.php?gid=1234567&t=0a1b2c3d4e", torrentsPage());

    await start();

    expect(
      screen.getByRole("button", { name: "EH nHanced settings" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Query Builder" }),
    ).not.toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
  });

  it("shows the buttons of a list and the gear where the page has no search", async () => {
    at("/popular", searchPage({ search: false }));

    await start();

    expect(screen.getAllByTitle("Send to Transmission")).toHaveLength(
      GALLERIES.filter(({ torrents }) => torrents.length).length,
    );
    expect(
      screen.getByRole("button", { name: "EH nHanced settings" }),
    ).toBeInTheDocument();
    expect(document.documentElement).toHaveClass("nexh-ui");
  });

  it("shows the gear on a gallery's page", async () => {
    at("/g/1234567/0a1b2c3d4e/", galleryPage());

    await start();

    expect(
      screen.getByRole("button", { name: "EH nHanced settings" }),
    ).toBeInTheDocument();
  });

  it("does nothing on any other page", async () => {
    at("/news.php", newsPage());

    await start();

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass("nexh-ui");
  });
});

describe("a search, as it is submitted", () => {
  it("is rewritten in its canonical form, and its tags are counted", async () => {
    await settings.set("counts", { "f:stockings": 2 });
    at("/", searchPage({ query: "word -lang:korean female:stockings a:someone" }));
    await start();

    fireEvent.submit(form());

    expect(field()).toHaveValue('a:"someone"$ f:"stockings"$ -l:"korean"$ word');
    await vi.waitFor(async () =>
      expect(await settings.get("counts")).toEqual({ "f:stockings": 3, "l:korean": 1 }),
    );
  });

  it("is let through where the site disabled the field before", async () => {
    at("/", searchPage({ query: "f:stockings" }));
    await start();
    field().setAttribute("disabled", "1");

    fireEvent.submit(form());

    expect(field()).not.toBeDisabled();
    expect(field()).toHaveValue('f:"stockings"$');
  });

  it("is left as it is where it is empty, as the site disables it then", async () => {
    at("/", searchPage({ query: "  " }));
    await start();
    field().setAttribute("disabled", "1");

    fireEvent.submit(form());

    expect(field()).toBeDisabled();
    expect(await settings.get("counts")).toEqual({});
  });

  it("counts nothing until it is submitted", async () => {
    at("/", searchPage({ query: "f:stockings" }));
    await start();

    fireEvent.click(screen.getByRole("button", { name: "Query Builder" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(field()).toHaveValue('f:"stockings"$');
    expect(await settings.get("counts")).toEqual({});
  });
});

describe("the gear", () => {
  it("asks the background script to open the options page", async () => {
    const sent = vi.spyOn(promised.runtime, "sendMessage").mockResolvedValue(undefined);
    at("/", searchPage());
    await start();

    fireEvent.click(screen.getByRole("button", { name: "EH nHanced settings" }));

    expect(sent).toHaveBeenCalledWith({ tool: "eh-nhanced", ask: "openOptions" });
  });

  it("says so where the options page could not be opened", async () => {
    vi.spyOn(promised.runtime, "sendMessage").mockRejectedValue(new Error("no answer"));
    at("/gallerytorrents.php?gid=1234567&t=0a1b2c3d4e", torrentsPage());
    await start();

    fireEvent.click(screen.getByRole("button", { name: "EH nHanced settings" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The extension's options could not be opened.",
    );
  });
});
