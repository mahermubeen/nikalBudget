import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "api/bundled.js",
      "client/src/components/ui/**", // generated shadcn components
      "client/src/hooks/use-toast.ts", // generated shadcn hook
      "migrations/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,js}"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      // Classic hook correctness rules. (v7's React-Compiler rules such as
      // set-state-in-effect are not enabled: the dialogs reset form state in
      // effects on purpose, which is valid without the compiler.)
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // Express handlers and API payloads are typed loosely today; warn so new
      // code tightens them without blocking the gate on the existing ones.
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" },
      ],
      // `declare global { namespace Express {...} }` is how Express types are augmented.
      "@typescript-eslint/no-namespace": ["error", { allowDeclarations: true }],
    },
  },
  {
    // Browser code: no debug logging (it ships to every user's console). Errors and
    // warnings for real failures are fine. Audit finding F-022.
    files: ["client/src/**/*.{ts,tsx}"],
    rules: { "no-console": ["error", { allow: ["warn", "error"] }] },
  },
  {
    files: ["api/index.js", "scripts/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
);
