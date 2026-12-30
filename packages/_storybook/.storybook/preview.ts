import { themes } from "storybook/theming";
import type { Preview } from "storybook-solidjs-vite";

import "./preview.css";

export default {
  tags: ["autodocs"],
  parameters: {
    // The page has one theme, which the styles of the web give.
    backgrounds: { disable: true },
    docs: { theme: themes.dark },
    // Violations are shown beside a story, and fail no test.
    a11y: { test: "todo" },
  },
} satisfies Preview;
