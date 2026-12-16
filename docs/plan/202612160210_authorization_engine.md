# Authorization Engine

Split authorization into a generic engine in `@/shared/core/authz` and this project's rules in `@/core/authz`, so that the domain no longer knows about access. The command path becomes Application → Authorization → Domain: the bus asks the authorization layer, which reads its own index and, where a rule needs it, an aggregate's state; aggregates never ask about access.

```text
Application     CommandBus (commands)             Subscriptions (reads)        ← enforce (PEP)
                   │                                    │
Authorization   authorize ─ rules (@/core/authz) ─ canRead                    ← decide (PDP)
                   │        ScopeIndex ◀── stored events                       ← information (PIP)
                   │        Access aggregate: grant, revoke                    ← administration (PAP)
Domain          aggregate.handle / apply, process managers (knows nothing of access)
```

## Decisions

- **Placement:** the generic engine goes to `@/shared/core/authz`, following the rule that templates are in `@/shared/core/<layer>` and this project's code in `@/core/<layer>`. `@/core/authz` holds this project's roles, scope relations and rules.
- **Engine (`@/shared/core/authz`)**, which knows no aggregate:
  - `RoleLadder`: an ordered list of roles, each including the ones before it; `includes`, `stronger`, `is`.
  - `Access`: the aggregate of the grants on one scope, built for a ladder and its owner role; a scope always keeps an owner.
  - `ScopeIndex`: the scope tree, the grants, and the creator of each ID, built from stored events. What an event tells of its node, its parent and any attributes the rules read, comes from a `relations` function the project gives. `roleOf` takes the strongest role granted on the ID or above it, then lets an `elevate` function the project gives raise it, node by node, as the creator rule does.
  - `createAuthorizer`: the rules by target kind and command kind, with a `*` fallback per target kind. It allows the system actor, forbids a target kind without rules as an unknown scope, and gives each rule the index and the loader. `Rule.all` runs rules in order and stops at the first that forbids. The scope index gives `canRead(index, actor, id)`, which asks for the configured read role.
- **Rules (`@/core/authz`)**: the roles `viewer` to `owner`, the relations of `section`, `document`, `referent` and `link` events, the creator rule for comments, and the rules of `Policy` today, unchanged in effect. Its specs are those of `Policy` and `AccessIndex` today.
- **Registry:** `@/core/domain/aggregates` lists only the domain's aggregates. `@/core/app/aggregates` adds `access`, for both the server and the client.
- **Layers:** `shared/core/authz` uses `shared/core/es`; `core/authz` uses it, `core/domain` and `shared/core/es`; the application of each side and `web` may use both; `core/domain` uses neither. `packages/core/src/app/*.ts` is a layer of its own, `core/app`, that both sides may use.

## Steps

- [x] Engine: `RoleLadder`, `Access`, `ScopeIndex` and `createAuthorizer` in `@/shared/core/authz`, with specs over a small sample of relations and rules, and its layer in the boundaries config.
- [x] Rules: `@/core/authz` in place of `domain/access` and `readModel/AccessIndex`, with their specs; the registry in `@/core/app/aggregates`; access control, the local server and the web panes switched to it. Lint, unit tests and e2e pass.
- [x] Documents: the layer diagram and the layout in the architecture document, and the code names in the glossary.
