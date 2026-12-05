import { defineConfig } from "vitest/config";

// The docs tests never need the Astro tsconfig, so the same empty tsconfig is used here as in the
// root `vitest.config.ts`: the two ways of running them then behave alike.
export default defineConfig({
  esbuild: { tsconfigRaw: "{}" },
  test: { include: ["tests/**/*.test.ts"] },
});
