import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { showPage } from "../../../test/show-page";
import { X_POSTS, xPostPage } from "../../../test/x";
import { getSeen } from "../seen";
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

it("remembers nothing of what a private window shows", async () => {
  showPage(xPostPage({ ...X_POSTS.fresh, liked: true, reposted: true }));

  const buttons = await start({ privateWindow: true });
  stop = () => buttons.stop();
  expect(screen.getByRole("button", { name: /Take back/ })).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(await getSeen(X_POSTS.fresh.id)).toBeNull();
});

it("remembers what a window that is not private shows", async () => {
  showPage(xPostPage({ ...X_POSTS.fresh, liked: true, reposted: true }));

  const buttons = await start({ privateWindow: false });
  stop = () => buttons.stop();

  await waitFor(async () =>
    expect(await getSeen(X_POSTS.fresh.id)).toMatchObject({
      liked: true,
      retweeted: true,
    }),
  );
});
