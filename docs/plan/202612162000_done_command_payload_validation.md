# Validating command payloads at the bus with Typia

The bus takes commands typed `DomainCommand<string, unknown>`, as they come from the network. This change makes it
check each command against the command types of its aggregate before anything reads it. The validators are written by
Typia's transform at build time, so the TypeScript types of the domain are the only schema. The setup follows
legacity_util (`docs/plan/202611101054_done_core_rpc_typia.md`, `packages/shared/develop/typia.ts`).

## Decisions

- **Typia 15.5.0, ttsc 0.38.5 and @ttsc/unplugin 0.38.5.** These are the newest versions that are about two weeks old,
  as in legacity_util. Typia 15.5.0 needs ttsc `>=0.38.0`, and ttsc 0.38 accepts the TypeScript 7.0 used here
  (`>=6.0.0`). legacity_util stays on 15.1.0 only because of its TypeScript 6 tooling.
- **`@/shared` depends on no validation library.** It holds the types of the Standard Schema (v1), which Typia's
  validators implement. Typia is a dependency of `@/core` only, where the command types are.
- **The validator of an aggregate checks its whole command union.** `createValidateEquals` is given the union of
  commands derived from the entity's handlers, metadata included, unbranded with `UnbrandDeep`, since Typia cannot
  validate a branded primitive. It refuses a property the type does not name, as a payload is stored in its events as
  it is. The kind is checked first on its own, as Typia's issue for an unknown kind spells out the whole union.
- **Validation comes first.** The bus validates before `authorize`, because authorization reads the payload, such as
  the creator of a comment. An invalid command is answered with `{ kind: "invalid"; issues }`.
- **The transform runs only on modules that mention typia.** As in legacity_util, each transform waits for the
  project's type check. The plugin helper lives in `develop/typia.ts` at the root. `vitest.config.ts` and
  `packages/web/vite.config.ts` use it, since the web prototype runs the bus in the browser.

## Steps

- [x] Typia in `@/core`, ttsc and @ttsc/unplugin at the root, `develop/typia.ts`, and the plugin in the Vitest and
      Vite configs.
- [x] The Standard Schema types in `@/shared`, and an optional validator on `AnyAggregate`.
- [x] The bus validates commands and answers `invalid`. Specs for it with a stub validator.
- [x] The Typia validators of every aggregate in `@/core`, including access. Specs that refuse a wrong payload, a
      wrong kind and wrong metadata, and accept every command the domain's specs send.
- [x] Update `docs/ARCHITECTURE.md` and `docs/TODO.md`.
- [x] Verify: `pnpm lint`, `pnpm test`, `pnpm --filter @/web build`, and the e2e tests.

## Results

- `pnpm lint` passes, and `pnpm test` passes (30 files, 208 tests), so every command the existing specs send through
  the bus is valid. `pnpm --filter @/web build` bundles the validators Typia wrote.
- The e2e tests pass but one: the position of the bubble menu
  (`selecting text in the view shows a menu above its end that annotates the selection`), which fails the same way
  on the commit before Typia was added.
- The first run built Typia's native plugin in about 75 s.
