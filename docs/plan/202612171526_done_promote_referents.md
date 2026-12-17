# Promote comments to topics, and topics to relations

A comment can be promoted to a topic of its workspace, and a topic can be marked as a relation, so that one concept is both a topic, annotated and described like any other, and a relation that links are labeled with. The kind `relation` goes away: a relation is a topic with the relation mark. Promotion goes one way for now.

| From | To | Command | What changes |
| --- | --- | --- | --- |
| comment | topic | `Referent.promote` | kind becomes `topic`, and the parent moves from the commented document to its workspace |
| topic | topic marked as a relation | `Referent.markAsRelation` | `asRelation: true`; kind and parent stay |

## Decisions

- **A mark, not a kind:** `ReferentState.asRelation` marks a topic as usable as a relation. A relation is then also a candidate for a span, has details, mentions and relations of its own, and is drawn as a node like any topic.
- **Who may promote:**
  - A comment needs annotator on its workspace, the same role that creating a topic there needs. Its creator stops acting as an editor on it, as it is no longer a comment.
  - Marking a topic needs annotator on it, as other referent commands do.
- **Where a promoted comment goes:** to the workspace that holds the commented document, named in the payload. The policy refuses any other workspace. Its details document, its aliases and the annotation that points at it stay, so the span now mentions a topic.
- **Reading:** the scope tree reparents the comment, and the server re-checks whether each subscriber may still read it. `referentsOf` lists it from then on.
- **Existing data:** early development, so referents created with kind `relation` are not migrated.

## Steps

1. **Domain:**
   - `Referent.promote` takes `{ parent: { kind: "workspace", id } }` and gives `promoted`. It refuses a referent that is not a comment (`notComment`) or is deleted.
   - `Referent.markAsRelation` gives `markedAsRelation`. It refuses a comment (`notTopic`), a deleted referent, and one already marked.
   - Remove `relationKind`; `Annotate.newRelation` creates a topic, then marks it.
   - Update the specs and the validator cases.
2. **Access and discovery:**
   - `AccessIndex` reparents a promoted comment and sets its kind.
   - The policy for `promote` needs annotator on the payload's workspace and requires the comment to be under it.
   - `DiscoveryIndex` and `LocalAnswers` add a promoted comment to `referentsOf` of its workspace.
   - Add specs for each.
3. **Client:**
   - `Relations.relationsOf` reads the mark. Span candidates and search no longer leave relations out. The relation graph reads mentions of relations too.
   - The detail view offers 「トピックにする」 for a comment and 「関係として使う」 for an unmarked topic, and shows the properties of a relation for a marked one.
   - The seed marks its relations.
4. **Tests and docs:** e2e for promoting a comment and then marking it as a relation and using it in the tooltip; `docs/ARCHITECTURE.md`, `docs/Glossary.md` and `docs/requirements.md`.

## Open questions

- Demotion, such as taking the mark off a relation that links still use: left out until it is needed.
