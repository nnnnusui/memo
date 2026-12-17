# Relations per pair of referents

A relation is stated only by a link of kind `relation` from one referent to another, so the relations between two referents are held once per pair, whatever text mentions them. An annotation (`refersTo`) only mentions its target; choosing a relation while annotating also creates the pair's `relation` link, unless the pair already has it. The tooltip of a mark shows and edits the relations between the referent whose details hold the mark and the mark's target.

## Decisions

- **Where a relation lives:** only on `relation` links, from subject to object. The domain refuses `relation` on any other kind, and requires it on `relation` links. `relabel` takes a relation; removing a relation deletes its link.
- **Duplicates:** several relations per pair are allowed, such as 父親 and 恩師. The same triple (subject, relation, object) is not created twice when the client already reads it; two clients racing may still create it twice, and the graph merges the two into one edge.
- **Existing data:** early development, so `refersTo` links that carry a relation from earlier versions are not migrated; the graph reads them as plain mentions.
- **Tooltip editing:** the tooltip stays open while the focus is inside it, so its inputs can be used in text being edited, where it otherwise shows only while hovered.

## Steps

1. **Domain:** `Link.create` refuses a relation on a kind other than `relation`, and a `relation` link without one (`LinkError` `relationMismatch`). `relabel` requires `relation` and refuses links of other kinds. Update `Link.spec.ts` and the validator cases.
2. **Graph:** `RelationGraph` takes stated edges only from `relation` links between referents, one per triple. Mentions stay the `refersTo` links from text, left out where a stated edge links the pair.
3. **Annotate:** `toExisting` and `toNewTopic` take `{ subject, relation }` and give a plain mention plus `relate(subject, relation, target)`. `AnnotatePanel` reads the links from the subject and leaves out `relate` when the triple exists. `Annotate.relabel` requires a relation; add `Annotate.unrelate(link)`.
4. **Tooltip:** `TextTip` keeps the tooltip open while the focus is inside it. For a mark with a subject, `ReferentTip` lists the pair's relations first, with →/← relative to the tooltip's referent, a relation select to change each, a button to delete it, and a form to add one from the subject to the target. The target's other relations follow, read-only, as now.
5. **Detail view:** the relabel select of a stated relation no longer offers 未定; a button deletes the relation.
6. **Seed, tests and docs:** the seed's annotations with relations create `relation` links; update the specs, the e2e tests, `docs/ARCHITECTURE.md` and `docs/Glossary.md`.

## Open questions

- Promoting a comment to a topic and a topic to a relation, so that a concept used as a relation is also a topic: to be planned separately once agreed.
