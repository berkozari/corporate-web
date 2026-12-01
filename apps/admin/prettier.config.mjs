import baseConfig from "../../prettier.config.mjs";

export default {
  ...baseConfig,
  plugins: ["prettier-plugin-tailwindcss"],
  tailwindStylesheet: "./src/index.css",
  tailwindFunctions: ["cn", "clsx", "cva", "twMerge"],
};
