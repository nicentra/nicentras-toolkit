// Runs before every test file (see `test.setupFiles` in vitest.config.ts).
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { cookieChanges } from "./browser";
import { resetMenus } from "./menus";
import { resetPorts } from "./ports";

beforeEach(() => {
  // Ports, which fakeBrowser lacks, none connected or listened to.
  resetPorts();
  // Firefox's menus, which fakeBrowser lacks, with no item.
  resetMenus();
  // Changes of cookies, which fakeBrowser lacks, listened for by nothing.
  cookieChanges.removeAllListeners();
  Object.assign(fakeBrowser.cookies, { onChanged: cookieChanges });
  // Storage's keys without their values (`getKeys`, Firefox 143), which
  // fakeBrowser lacks: those of what is kept. Its own `get` is taken now, so
  // that a test that spies on `get` sees only the code's calls.
  const local = fakeBrowser.storage.local;
  const getAll = local.get.bind(local);
  Object.assign(local, {
    getKeys: async () => Object.keys(await getAll(null)),
  });
});

afterEach(() => {
  // Unmount what the test rendered and empty the in-memory browser, so no
  // test sees another's components, storage or listeners.
  cleanup();
  fakeBrowser.reset();
});
