import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PIXIV_WORK, standInPixiv } from "../../../test/pixiv";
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

  const button = await start();
  stops.push(() => button.stop());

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
