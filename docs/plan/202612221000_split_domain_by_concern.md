# Split the domain by concern

## Intent

Group `@/core/domain` by what each part is for, so the core data model reads apart from what concurrent editing needs,
and from the unit people use the application in.

## Decisions

- `model`: the core data representation: pieces and the characters they address (`Piece`, `CharRef`, `Span`),
  referents, links and their kinds, documents, the removal of a section, and the system's styles. A link end addresses
  characters, so pieces belong here, not to editing. Documents stay with referents: a document is the body of a
  referent, a section is a referent embedded in one, and a heading names its referent.
- `editing`: what concurrent editing needs: text chunks, placement with its tombstones, the cross-chunk move, and the
  piece index. Edit sessions, as a read model of the history, will go here.
- `space`: the workspace aggregate, the unit people use the application in. Authorization defines no aggregate and
  stays its own layer, `@/core/authz`.
- `readModel`: what reads several of them: the discovery index, the name index and the relation graph.
- `id.ts` and `aggregates.ts` stay at the top of the domain, as every part uses the IDs.
- Each folder is flat: one file per concept, no folder per aggregate.
- Lint enforces the direction: `model` uses no other part; `editing` uses `model`; `space` uses neither; `readModel`
  uses `model` and `editing`. The other layers may use every part.

## Steps

1. Move the files with `git mv` and update the imports.
2. Split `core/domain` into its parts in `.oxlintrc.boundaries.json`.
3. Update `docs/ARCHITECTURE.md`.
