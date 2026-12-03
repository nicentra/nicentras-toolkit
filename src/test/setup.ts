// Runs before every test file (see `test.setupFiles` in vitest.config.ts).
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

afterEach(() => {
  // Unmount what the test rendered and empty the in-memory browser, so no
  // test sees another's components, storage or listeners.
  cleanup();
  fakeBrowser.reset();
});
