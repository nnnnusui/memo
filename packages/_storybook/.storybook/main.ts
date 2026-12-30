import type { StorybookConfig } from "storybook-solidjs-vite";

export default {
  stories: [{ directory: "../../web/src", files: "**/*.stories.tsx", titlePrefix: "web" }],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y", "@storybook/addon-vitest"],
  framework: "storybook-solidjs-vite",
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
} satisfies StorybookConfig;
