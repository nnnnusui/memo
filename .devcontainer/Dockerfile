FROM node:24-bookworm

RUN apt-get update -y \
  && apt-get install -y --no-install-recommends git \
  && rm -rf /var/lib/apt/lists/*

# pnpm is pinned by `packageManager` in package.json and provided through corepack
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
