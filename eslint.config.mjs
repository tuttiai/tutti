import tseslint from "typescript-eslint";
import security from "eslint-plugin-security";

export default tseslint.config(
  // Global ignores
  {
    ignores: [
      "dist/",
      "node_modules/",
      "docs/",
      "website/",
      "coverage/",
      "**/*.d.ts",
      "**/*.js",
      "**/*.mjs",
      // Sample projects the repo-map tests scan as data, not code we lint.
      "**/tests/fixtures/**",
    ],
  },

  // Type-checked rules for all TypeScript source files
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        // From typescript-eslint 8.72.1 a one-off run (the CLI, CI) builds a
        // separate Program per tsconfig, each with its own copy of every
        // declaration file. Across this repo's packages that took lint from
        // 4 GB of heap to 8.5 GB, past Node's default limit. Keeping the
        // project service's shared registry holds it where it was.
        disallowAutomaticSingleRunInference: true,
      },
    },
  },

  // Test files are not in any package tsconfig (those include only src), so
  // the project service cannot type them. Point them at a dedicated project
  // that includes every tests/ directory instead.
  {
    files: ["packages/*/tests/**/*.ts", "voices/*/tests/**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: ["./tsconfig.eslint.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Security plugin
  security.configs.recommended,

  // Custom rules for all source files
  {
    files: ["packages/*/src/**/*.ts", "voices/*/src/**/*.ts"],
    rules: {
      // Core JS
      "no-console": "error",
      "no-debugger": "error",
      "no-var": "error",
      "prefer-const": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-throw-literal": "off", // Superseded by @typescript-eslint/only-throw-error

      // TypeScript
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-unsafe-return": "error",
      "@typescript-eslint/explicit-function-return-type": ["error", { allowExpressions: true }],
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/only-throw-error": "error",

      // Security
      "security/detect-object-injection": "warn",
      "security/detect-non-literal-regexp": "warn",
      "security/detect-possible-timing-attacks": "warn",
      "security/detect-non-literal-fs-filename": "warn",
    },
  },

  // CLI commands: allow console.log and dynamic file paths (score loading,
  // export, init scaffolding all operate on user-supplied paths resolved
  // at runtime via path.resolve()).
  {
    files: ["packages/cli/src/**/*.ts"],
    rules: {
      "no-console": "off",
      "security/detect-non-literal-fs-filename": "off",
    },
  },

  // Modules whose core purpose is dynamic file I/O on operator-supplied
  // paths (filesystem/sandbox/rag voices, deploy bundling, golden-eval
  // store, json telemetry exporter, studio static SPA serving). Each
  // call site is bounded by config or validated by an upstream sanitiser
  // (e.g. `resolveSafe` in `studio.ts`), so the heuristic just generates
  // noise here rather than catching real bugs.
  {
    files: [
      "voices/filesystem/src/**/*.ts",
      "voices/sandbox/src/**/*.ts",
      "voices/rag/src/**/*.ts",
      "packages/deploy/src/**/*.ts",
      "packages/core/src/eval/golden/**/*.ts",
      "packages/telemetry/src/exporters/**/*.ts",
      "packages/server/src/routes/studio.ts",
    ],
    rules: {
      "security/detect-non-literal-fs-filename": "off",
    },
  },

  // Test files: relax type safety rules that conflict with test patterns
  {
    files: ["**/tests/**/*.ts", "**/*.test.ts"],
    rules: {
      // Test doubles implement async interfaces without awaiting anything.
      "@typescript-eslint/require-await": "off",
      // `expect(mock.method)` reads a method off a mock without calling it,
      // which this rule cannot tell apart from a genuinely unbound method.
      "@typescript-eslint/unbound-method": "off",
      // Tests pass async handlers to void-returning hooks (event listeners,
      // mock implementations) on purpose, to exercise rejection handling.
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: false }],
      // Several tests deliberately throw or reject with non-Error values to
      // prove the code under test normalises them.
      "@typescript-eslint/only-throw-error": "off",
      "@typescript-eslint/prefer-promise-reject-errors": "off",
      // Same `_` convention as src: unused mock parameters keep the signature.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/explicit-function-return-type": "off",
      "@typescript-eslint/no-floating-promises": "off",
      "security/detect-object-injection": "off",
      "security/detect-non-literal-fs-filename": "off",
    },
  },
);
