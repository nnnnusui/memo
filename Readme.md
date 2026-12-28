# memo

A text workspace where any range of text can carry extra structure as an ID link: learning notes first, then blogs and novels. See [requirements](docs/requirements.md) and [architecture](docs/ARCHITECTURE.md); the code is in `packages/*`.

## Development

Open the folder in the dev container (`.devcontainer`), which provides Node.js, pnpm, and the GitHub CLI (`gh`), and Chromium for Playwright, then:

```sh
pnpm install
pnpm dev    # the web prototype at http://localhost:3000, and the server on Cloudflare's runtime at http://127.0.0.1:3100
pnpm dev:web     # the web prototype alone, which needs the server
pnpm dev:worker  # the server alone
pnpm lint   # build the lint plugin, then tsc -b and oxlint in every package
pnpm test   # vitest over every package but the lint plugin
pnpm test:lint-plugins  # the lint plugin's tests, which run Oxlint
pnpm test:e2e  # browser tests of the web prototype (Playwright), on servers of their own
```

In development you sign in by any name. To sign in with Google too, register an OAuth client of the type "Web application" in the [Google Cloud console](https://console.cloud.google.com/auth/clients) with the redirect URI `http://localhost:3000/api/login/callback`, and write it to `packages/worker/.dev.vars`, which Git ignores:

```sh
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
```
