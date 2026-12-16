# JSX class lint

Port the JSX class lint plugin of legacity_util (`packages/_eslint-plugin-jsx-class`) to this repository and run its `jsx-class/format` rule on the TSX of `@/web`, so class lists are sorted and grouped, state-dependent classes become `data-*` variants, and JSX attributes follow one layout.

## Decisions

- **Package:** `packages/eslint-plugin-jsx-class`, named `@/eslint-plugin-jsx-class`, kept as a package of its own since Oxlint loads it as built ESM (`dist/index.js`). The sources and tests are taken as they are; only paths and versions change.
- **Build:** the plugin is built before linting: `pnpm lint` builds it first, and so does its test suite. `dist` is ignored by Git.
- **Config:** `packages/web/.oxlintrc.json` loads the plugin for `**/*.tsx` with `jsx-class/format` as a warning (failing `--deny-warnings`), with the options legacity_util uses: `maxClassLength: 100`, `functionName: "cn"`, `importSource: "@/web/fn/cn"`, `arrowBodyParens: "multiline-new-line"`, `nestedTags: "new-line"`.
- **Layers:** the plugin is a tool of its own: a `tool` element in the boundaries config that imports nothing of the application, and nothing of the application imports it.
- **Existing TSX:** fixed by the rule's `--fix` in one pass; what it leaves for review, such as a class chosen by a conditional, is rewritten by hand into `data-*` variants.

## Steps

1. Port the package: sources, tests, build, the lint and test scripts, and the boundaries element.
2. Enable `jsx-class/format` for `@/web` and fix the existing TSX.
3. Docs: ARCHITECTURE.md (the package and the lint) and the plugin's README.
