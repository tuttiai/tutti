import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "json-summary"],
      reportsDirectory: "./coverage",
      // The pure, security-relevant modules. The React views need a DOM
      // environment, which this package does not install.
      include: ["src/event-guard.ts", "src/replay-export.ts", "src/components/ErrorBoundary.tsx"],
      exclude: ["dist/**", "**/*.d.ts"],
      thresholds: { lines: 90, functions: 90, branches: 80, statements: 90 },
    },
  },
});
