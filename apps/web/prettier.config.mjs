import baseConfig from "../../prettier.config.mjs";

const config = {
  ...baseConfig,
  plugins: ["prettier-plugin-tailwindcss"],
  tailwindStylesheet: "./src/app/globals.css",
  tailwindFunctions: ["cn", "clsx", "cva", "twMerge"],
};

export default config;
