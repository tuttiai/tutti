import { defineConfig } from "vitest/config";

// A bare `npx vitest run` at the repository root. `docs/` is not a root workspace and carries its
// own install, so its `tsconfig.json` extends `astro/tsconfigs/strict`, which the root install
// cannot resolve. esbuild looks a tsconfig up per file and fails the whole suite when it cannot
// read one. The docs tests are plain Node tests that need none of it, so the docs project hands
// esbuild an empty tsconfig and the lookup never happens. It must be the string "{}": vite skips
// the lookup only for a string, and still reads a tsconfig when given an object. Everything else
// runs exactly as before.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "root",
          exclude: ["**/node_modules/**", "**/dist/**", "docs/tests/**"],
        },
      },
      {
        esbuild: { tsconfigRaw: "{}" },
        test: { name: "docs", include: ["docs/tests/**/*.test.ts"] },
      },
    ],
  },
});
