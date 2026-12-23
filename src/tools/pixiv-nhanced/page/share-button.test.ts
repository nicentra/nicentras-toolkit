import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PIXIV_OTHER_WORK,
  PIXIV_WORK,
  type PixivBehaviour,
  type PixivStandIn,
  standInPixiv,
} from "../../../test/pixiv";
import { showPixiv } from "../../../test/pixiv-page";
import type { Settings } from "../settings";
import { installShareButton } from "./share-button";

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

/** A work's page of the stand-in pixiv with its script, and the tool's button in it. */
function onPixiv(
  pixiv: PixivStandIn = standInPixiv(),
  {
    kept = { linkHost: "www.pixiv.net", follow: true },
    signedIn = true,
    path,
    behaviour = {},
    copy = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
  }: {
    kept?: Settings;
    signedIn?: boolean;
    path?: string;
    behaviour?: PixivBehaviour;
    copy?: (text: string) => Promise<void>;
  } = {},
) {
  stops.push(showPixiv(pixiv, { signedIn, path, behaviour }));
  const button = installShareButton({
    kept,
    copy,
    times: { step: 1_000, look: 5, ask: 10, again: 100 },
  });
  stops.push(() => button.stop());
  return { pixiv, copy, button, kept };
}

const shareButtons = () => [
  ...document.querySelectorAll<HTMLButtonElement>(".pnx-share-button"),
];
function theButton(): HTMLButtonElement {
  const [button, ...more] = shareButtons();
  if (!button || more.length > 0) throw new Error("Not one share button.");
  return button;
}
const toast = () => document.querySelector(".pnx-toast");
const says = (words: string) => waitFor(() => expect(toast()).toHaveTextContent(words));
const pressed = (value: boolean) =>
  waitFor(() => expect(theButton()).toHaveAttribute("aria-pressed", String(value)));

describe("the share button", () => {
  it("is right after pixiv's heart, drawn as it is, once", async () => {
    onPixiv();

    const bar = document.querySelector("main section");
    const blocks = [...(bar?.children ?? [])].map((block) =>
      block.querySelector(".pnx-share-button")
        ? "share"
        : block.querySelector(".gtm-main-bookmark")
          ? "heart"
          : "other",
    );
    expect(blocks).toEqual(["other", "heart", "share", "other"]);
    // pixiv's classes for the heart, but those its analytics counts clicks by.
    expect([...theButton().classList]).toEqual([
      "sc-d9289f76-0",
      "ebkyxS",
      "pnx-share-button",
    ]);
    expect(theButton().closest(".pnx-share")).toHaveClass("sc-965831fb-3");
    // pixiv draws again: nothing is added twice.
    document.querySelector("main")?.append(document.createElement("div"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(shareButtons()).toHaveLength(1);
  });

  it("names the artist as pixiv gives them, on a work's page under a language", async () => {
    onPixiv(standInPixiv(), { path: `/en/artworks/${PIXIV_WORK.id}` });

    expect(
      await screen.findByRole("button", {
        name: `Copy the link, bookmark and follow ${PIXIV_WORK.userName}`,
      }),
    ).toHaveAttribute(
      "title",
      `Copy the link, bookmark and follow ${PIXIV_WORK.userName}`,
    );
  });

  it("is pressed where pixiv says the work is bookmarked", async () => {
    onPixiv(standInPixiv({ bookmarked: [PIXIV_WORK.id] }));

    await pressed(true);
    expect(theButton()).toHaveAccessibleName("Take back the bookmark");
  });

  it("follows the work pixiv shows as it goes to another without a load", async () => {
    onPixiv(standInPixiv({ bookmarked: [PIXIV_OTHER_WORK.id] }));
    await screen.findByRole("button", { name: /follow Made-up Painter$/ });

    fireEvent.click(screen.getByRole("link", { name: PIXIV_OTHER_WORK.title }));

    await waitFor(() =>
      expect(document.location.pathname).toBe(`/en/artworks/${PIXIV_OTHER_WORK.id}`),
    );
    await pressed(true);
    expect(theButton()).toHaveAttribute("data-work", String(PIXIV_OTHER_WORK.id));
  });

  it("copies the work's link in the click itself, then bookmarks and follows", async () => {
    const { pixiv, copy } = onPixiv(standInPixiv(), {
      kept: { linkHost: "www.phixiv.net", follow: true },
    });
    const button = theButton();

    fireEvent.click(button);
    // Before anything is awaited: the clipboard takes it only in the click.
    expect(copy).toHaveBeenCalledExactlyOnceWith(
      `https://www.phixiv.net/artworks/${PIXIV_WORK.id}`,
    );

    await says(`Copied the link, bookmarked and followed ${PIXIV_WORK.userName}.`);
    expect(pixiv.done).toEqual([
      { action: "bookmark", id: PIXIV_WORK.id },
      { action: "follow", userId: PIXIV_WORK.userId },
    ]);
    await pressed(true);
    expect(toast()).toHaveAttribute("role", "status");
  });

  it("takes the bookmark back on a second click, copies nothing and unfollows nobody", async () => {
    const { pixiv, copy } = onPixiv();
    fireEvent.click(theButton());
    await says(`Copied the link, bookmarked and followed ${PIXIV_WORK.userName}.`);
    await pressed(true);

    fireEvent.click(theButton());

    await says("Took back the bookmark.");
    expect(copy).toHaveBeenCalledOnce();
    expect(pixiv.done.map(({ action }) => action)).toEqual([
      "bookmark",
      "follow",
      "unbookmark",
    ]);
    expect(pixiv.following).toContain(PIXIV_WORK.userId);
    await pressed(false);
  });

  it("follows pixiv's heart: a bookmark given by hand presses it", async () => {
    const { pixiv } = onPixiv();
    await pressed(false);

    fireEvent.click(document.querySelector(".gtm-main-bookmark") as Element);

    await pressed(true);
    expect(pixiv.done).toEqual([{ action: "bookmark", id: PIXIV_WORK.id }]);
  });

  it("does nothing else where the link could not be copied", async () => {
    const { pixiv } = onPixiv(standInPixiv(), {
      copy: () => Promise.reject(new Error("No clipboard.")),
    });

    fireEvent.click(theButton());

    await says("The link could not be copied, so nothing else was done.");
    expect(pixiv.done).toEqual([]);
  });

  it("follows nobody, and says so, once the follow is turned off", async () => {
    const { button, kept, pixiv } = onPixiv();

    kept.follow = false;
    button.refresh();

    fireEvent.click(screen.getByRole("button", { name: "Copy the link and bookmark" }));
    await says("Copied the link and bookmarked.");
    expect(pixiv.done.map(({ action }) => action)).toEqual(["bookmark"]);
  });

  it("says that pixiv is signed out, and does nothing there", async () => {
    const { pixiv, copy } = onPixiv(standInPixiv(), { signedIn: false });

    fireEvent.click(theButton());

    await says(
      "Copied the link. pixiv is signed out, so nothing else was done: sign in to bookmark and follow.",
    );
    expect(copy).toHaveBeenCalledOnce();
    expect(pixiv.done).toEqual([]);
  });

  it("does not reach pixiv's page, which would take the click as its own", () => {
    onPixiv();
    const heard = vi.fn();
    document.addEventListener("click", heard);

    fireEvent.click(theButton());

    document.removeEventListener("click", heard);
    expect(heard).not.toHaveBeenCalled();
  });
});
