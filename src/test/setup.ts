// Runs before every test file (see `test.setupFiles` in vitest.config.ts).
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { resetPorts } from "./ports";

beforeEach(() => {
  // Ports, which fakeBrowser lacks, none connected or listened to.
  resetPorts();
});

afterEach(() => {
  // Unmount what the test rendered and empty the in-memory browser, so no
  // test sees another's components, storage or listeners.
  cleanup();
  fakeBrowser.reset();
});
