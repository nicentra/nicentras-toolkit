import { defineConfig } from "vitest/config";

// The browser tests: the built extension in a real Firefox (tests/e2e/firefox.ts).
export default defineConfig({
  test: {
    include: ["tests/e2e/**/*.test.ts"],
    // One Firefox at a time, and time for it to start.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
