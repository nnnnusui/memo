import type { TSESLint } from "@typescript-eslint/utils";

import classFormat from "./class-format.js";
import format from "./format.js";
import jsxAttributes from "./jsx-attributes.js";
import preferDataVariants from "./prefer-data-variants.js";

/** ESLint v9-compatible plugin, also loaded directly by Oxlint. @scope * */
const plugin: TSESLint.Linter.Plugin = {
  meta: { name: "jsx-class", version: "0.1.0" },
  rules: {
    format,
    "class-format": classFormat,
    "prefer-data-variants": preferDataVariants,
    "jsx-attributes": jsxAttributes,
  },
};

export default plugin;
