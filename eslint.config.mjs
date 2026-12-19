// @ts-check
import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

/**
 * Lint rules for the API. Type aware rules are on because most bugs in a Nest service are promises
 * nobody awaits or values typed as any that slip through.
 */
export default tseslint.config(
  { ignores: ["dist/", "dist-scripts/", "agent/dist/", "coverage/", "node_modules/", "eslint.config.mjs"] },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["test/*.json"] },
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      // `_` marks values that are left out on purpose, for example when destructuring a field away.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true, varsIgnorePattern: "^_" }]
    }
  },
  {
    files: ["**/*.spec.ts", "test/**/*.ts"],
    rules: {
      // Tests read untyped JSON response bodies from supertest and pass jest mocks around as methods.
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/unbound-method": "off"
    }
  }
);
