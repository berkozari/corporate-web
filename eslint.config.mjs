import nodeConfig from "@corporate-web/eslint-config/node";

export default [
  ...nodeConfig,
  {
    ignores: ["apps/**", "packages/**", ".husky/_/**", ".ci-logs/**"],
  },
];
