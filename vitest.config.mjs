import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.mjs", "packages/*/test/**/*.test.ts", "src/*/test/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
  },
});
