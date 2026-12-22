import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { showPage } from "../../../test/show-page";
import { X_POSTS, xPostPage } from "../../../test/x";
import * as settings from "../settings";
import { start } from "./main";

let stop: () => void = () => undefined;
afterEach(() => stop());

it("draws by the settings kept, and follows a change made on the options page", async () => {
  await settings.setSome({ follow: false });
  showPage(xPostPage(X_POSTS.fresh));

  const buttons = await start();
  stop = () => buttons.stop();

  expect(document.documentElement).toHaveClass("tnx-ui");
  expect(
    screen.getByRole("button", { name: "Copy the link, like and retweet" }),
  ).toBeInTheDocument();

  await settings.setSome({ follow: true });

  await waitFor(() =>
    expect(
      screen.getByRole("button", {
        name: "Copy the link, like, retweet and follow @made_up_artist",
      }),
    ).toBeInTheDocument(),
  );
});
