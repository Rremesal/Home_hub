// Reference ESLint flat config for Home Hub. Copy to the repo root as eslint.config.mjs.
// Enforces the rules described in ../SKILL.md; keep both in sync.
import { defineConfig, globalIgnores } from "eslint/config";
import stylistic from "@stylistic/eslint-plugin";
import angular from "angular-eslint";
import js from "@eslint/js";
import perfectionist from "eslint-plugin-perfectionist";
import unicorn from "eslint-plugin-unicorn";
import tseslint from "typescript-eslint";
import globals from "globals";

export default defineConfig(
  globalIgnores(["**/dist/**", "**/.angular/**", "**/coverage/**", "**/drizzle/**"]),

  // ---- All TypeScript ----
  {
    files: ["**/*.ts"],
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      "@stylistic": stylistic,
      perfectionist,
      unicorn,
    },
    rules: {
      // Formatting
      ...stylistic.configs.customize({
        quotes: "double",
        semi: true,
        indent: 2,
        commaDangle: "always-multiline",
        braceStyle: "1tbs",
        arrowParens: true,
      }).rules,
      "@stylistic/max-len": [
        "error",
        { code: 100, ignoreStrings: true, ignoreTemplateLiterals: true, ignoreUrls: true },
      ],
      "@stylistic/linebreak-style": ["error", "unix"],
      curly: ["error", "all"],

      // Imports: node built-ins, external, @home-hub/*, relative.
      // Longest line first within each group; type imports stay in their group.
      "perfectionist/sort-imports": [
        "error",
        {
          type: "line-length",
          order: "desc",
          fallbackSort: { type: "alphabetical", order: "asc" },
          internalPattern: ["^@home-hub/.+"],
          newlinesBetween: 1,
          groups: [
            ["type-builtin", "value-builtin"],
            ["type-external", "value-external"],
            ["type-internal", "value-internal"],
            [
              "type-parent",
              "type-sibling",
              "type-index",
              "value-parent",
              "value-sibling",
              "value-index",
            ],
            "unknown",
          ],
        },
      ],
      // Names inside one import statement follow the same rule.
      "perfectionist/sort-named-imports": [
        "error",
        { type: "line-length", order: "desc", fallbackSort: { type: "alphabetical", order: "asc" } },
      ],
      "no-duplicate-imports": ["error", { allowSeparateTypeImports: true }],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      "unicorn/prefer-node-protocol": "error",

      // Files: kebab-case (dots for type suffixes are fine: item.service.ts)
      "unicorn/filename-case": ["error", { case: "kebabCase" }],

      // TypeScript
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],

      // Functions and exports
      "func-style": ["error", "expression"],
      "prefer-arrow-callback": "error",
      "no-restricted-syntax": [
        "error",
        { selector: "TSEnumDeclaration", message: "Use a string union or an `as const` array instead of enum." },
        { selector: "ExportDefaultDeclaration", message: "Use named exports." },
      ],

      // Naming
      "@typescript-eslint/naming-convention": [
        "error",
        { selector: "default", format: ["camelCase"], leadingUnderscore: "allow" },
        { selector: "import", format: ["camelCase", "PascalCase"] },
        { selector: "variable", format: ["camelCase", "UPPER_CASE", "PascalCase"] },
        {
          selector: "variable",
          types: ["boolean"],
          format: ["PascalCase"],
          prefix: ["is", "has", "can", "should"],
        },
        { selector: "typeLike", format: ["PascalCase"] },
        {
          selector: "typeLike",
          format: ["PascalCase"],
          custom: { regex: "^[IT][A-Z]", match: false },
        },
        // Object keys often mirror external formats (env vars, HTTP headers, GraphQL, SQL).
        { selector: ["objectLiteralProperty", "typeProperty"], format: null },
      ],
    },
  },

  // ---- Angular app ----
  {
    files: ["apps/web/**/*.ts"],
    extends: [angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    languageOptions: { globals: globals.browser },
    rules: {
      "@angular-eslint/component-selector": [
        "error",
        { type: "element", prefix: "app", style: "kebab-case" },
      ],
      "@angular-eslint/directive-selector": [
        "error",
        { type: "attribute", prefix: "app", style: "camelCase" },
      ],
      "@angular-eslint/prefer-on-push-component-change-detection": "error",
      "@angular-eslint/prefer-signals": "error",
    },
  },
  {
    files: ["apps/web/**/*.html"],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {
      "@angular-eslint/template/prefer-control-flow": "error",
    },
  },

  // ---- Node (API, tooling) ----
  {
    files: ["apps/api/**/*.ts", "packages/**/*.ts"],
    languageOptions: { globals: globals.node },
  },

  // ---- Files where tools require a default export ----
  {
    files: ["**/*.config.{ts,mjs,js}", "**/eslint.config.mjs"],
    rules: { "no-restricted-syntax": "off" },
  },
);
