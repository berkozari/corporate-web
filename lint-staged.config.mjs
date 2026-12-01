export default {
  "apps/web/**/*.{js,mjs,cjs,ts,tsx}": [
    "pnpm --filter @corporate-web/web exec eslint --fix",
    "prettier --write",
  ],

  "apps/admin/**/*.{js,mjs,cjs,ts,tsx}": [
    "pnpm --filter @corporate-web/admin exec eslint --fix",
    "prettier --write",
  ],

  "apps/api/**/*.{js,mjs,cjs,ts}": [
    "pnpm --filter @corporate-web/api exec eslint --fix",
    "prettier --write",
  ],

  "apps/worker/**/*.{js,mjs,cjs,ts}": [
    "pnpm --filter @corporate-web/worker exec eslint --fix",
    "prettier --write",
  ],

  "packages/contracts/**/*.{js,mjs,cjs,ts}": [
    "pnpm --filter @corporate-web/contracts exec eslint --fix",
    "prettier --write",
  ],

  "scripts/**/*.{js,mjs,cjs}": ["eslint --fix", "prettier --write"],

  "packages/eslint-config/**/*.{js,mjs,cjs}": ["prettier --write"],

  "./*.{js,mjs,cjs}": ["eslint --fix", "prettier --write"],

  "*.{json,jsonc,md,yaml,yml,css,scss,html}": ["prettier --write --ignore-unknown"],
};
