import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", ".coach-data/**"] },
  ...tseslint.configs.recommended,
  {
    files: ["apps/**/*.ts", "packages/**/*.ts"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "error",
      "no-console": ["error", { allow: ["error", "warn"] }],
    },
  },
  { files: ["**/test/**/*.ts", "**/*.test.ts", "fixtures/**/*.ts"], rules: { "no-console": "off" } },
);
