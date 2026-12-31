FROM node:24-bookworm

RUN apt-get update -y \
  && apt-get install -y --no-install-recommends git \
  && rm -rf /var/lib/apt/lists/*

# pnpm is pinned by `packageManager` in package.json and provided through corepack
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

# Chromium for the browser tests (`pnpm test:e2e`, `pnpm test:storybook`), with the system libraries it needs, and a CJK
# font so that screenshots of Japanese text are readable. Keep the version equal to `@playwright/test` in
# packages/web/package.json and to `playwright` in packages/_storybook/package.json:
# each Playwright release runs only its own browser build.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx -y playwright@1.66.1 install --with-deps chromium \
  && apt-get install -y --no-install-recommends fonts-noto-cjk \
  && rm -rf /var/lib/apt/lists/* \
  && chmod -R a+rX /ms-playwright

# Mount point of the volume that keeps Claude Code's login and settings across rebuilds (see devcontainer.json). It must
# exist in the image owned by `node`, or Docker creates the volume owned by root.
RUN mkdir -p /home/node/.claude && chown node:node /home/node/.claude
