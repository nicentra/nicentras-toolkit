import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PIXIV_FEED_PATH, PIXIV_WORK, standInPixiv } from "../../../test/pixiv";
import { showPixiv } from "../../../test/pixiv-page";
import * as settings from "../settings";
import { start } from "./main";

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

it("draws by the settings kept, and follows a change made on the options page", async () => {
  await settings.setSome({ follow: false });
  stops.push(showPixiv(standInPixiv()));

  const stop = new AbortController();
  const button = await start({ signal: stop.signal });
  stops.push(
    () => stop.abort(),
    () => button.stop(),
  );

  expect(document.documentElement).toHaveClass("pnx-ui");
  expect(
    await screen.findByRole("button", { name: "Copy the link and bookmark" }),
  ).toBeInTheDocument();

  await settings.setSome({ follow: true });

  await waitFor(() =>
    expect(
      screen.getByRole("button", {
        name: `Copy the link, bookmark and follow ${PIXIV_WORK.userName}`,
      }),
    ).toBeInTheDocument(),
  );
});

it("has the preview over a list of works by the settings kept, and follows a change of them", async () => {
  await settings.setSome({ hoverPreview: false, hoverDelay: 0 });
  stops.push(showPixiv(standInPixiv(), { path: PIXIV_FEED_PATH }));
  const stop = new AbortController();
  const button = await start({ signal: stop.signal });
  stops.push(
    () => stop.abort(),
    () => button.stop(),
  );
  const hover = () =>
    document
      .querySelector('[data-ga4-label="thumbnail_link"] img')
      ?.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }),
      );

  hover();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByRole("dialog")).toBeNull();

  await settings.setSome({ hoverPreview: true });
  await waitFor(() => {
    hover();
    expect(screen.getByRole("dialog", { name: "Artwork preview" })).toBeInTheDocument();
  });
});
