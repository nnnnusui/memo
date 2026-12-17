# Relations Labeled by Referents, and the Relation Map

A link can state a relation, named by a referent of kind `relation` such as 父親: 「B」 annotated as Bさん with 父親
in the details of Aさん states Aさん -(父親)-> Bさん. A read model gathers these relations with the inverses it derives,
and the web prototype draws the chosen ones as a map: a family tree over blood relations, a chart of people, or a map
of concepts. While the text is edited, a side panel shows the relations of the annotation, and the inverse that is not
defined yet.

## Decisions

- **The relation is a field of its own, not the kind.** `LinkState` gets `relation?: ReferentId`. `kind` stays for the
  meaning the system relies on: `describedBy` places details for access control, and `refersTo` is what text marks
  render. A user can rename or delete a relation referent; they must not be able to break these. A text annotation
  keeps `kind: "refersTo"` and adds the relation, so it both marks the span and states the relation. A link between two
  referents that states a relation has `kind: "relation"`.
- **Reading order is subject, relation, object.** `A -(父親)-> B` reads "A の父親は B", as Wikidata reads its
  statements.
- **Relations are referents of kind `relation`.** They have a label, aliases and details like any referent, so the
  vocabulary is grown and annotated by users. They are kept apart from topics, so the topic 父親 (what a father is)
  and the relation 父親 do not mix in the candidates for a span; the two may be joined by a `sameAs` link.
- **The subject of a text annotation is the referent its details describe:** the referent that the document of the
  link's section belongs to (`DocumentParent` of kind `referent`). A span in a document of a workspace, or in a
  comment's details, has no subject, and its relation states nothing; the UI says so. When the subject is another
  one, such as Cさん in 「Aさんの父親Bさんは、Cさんの息子である」 in the details of Aさん, the span is linked with
  `refersTo` alone, and the relation is a link between the two referents.
- **The properties of a relation are links of system kinds between relation referents,** not relations to built-in
  referents with fixed IDs, which would have to be seeded in every workspace and could be deleted:
  - `inverseOf`: 親 ⇔ 子. It holds both ways, so one link is enough. A symmetric relation, such as 兄弟 or 配偶者, is
    the inverse of itself: `Link` allows a self link for `inverseOf` only.
  - `subRelationOf`: 父親 ⊂ 親 ⊂ 血縁. It is transitive, and a map drawn over a relation includes its sub-relations,
    so the family tree is the map over 血縁.
- **Inverses are derived, never stored.** An inverse link would be a second copy that can disagree with the first.
  The inverse of a relation is the one it is `inverseOf`, or else the inverse of the nearest relation it is a
  sub-relation of, so Aさん -(父親)-> Bさん derives Bさん -(子)-> Aさん from 父親 ⊂ 親 ⇔ 子. When no inverse is
  found, the derived edge is drawn with its relation undefined.
- **The graph is a pure function in `@/core/domain/readModel`** (`RelationGraph`), from link, referent, document and
  section states, so the client builds it from the streams it holds, as its other lookups do, and a server-side
  projection can use it later. Each edge keeps the ID of the link that states it, so the map leads back to the text.
- **Discovery:** a `linksLabeled` query answers the links whose relation is a given referent. A map reads the relation
  referents of the workspace (`referentsOf`), the links between them (`linksFrom`), and the links labeled with the
  relations it draws, then the referents and sections at their ends.
- **Authorization:** `relabel` is a link command, so the existing rule for changing a link applies. A link's relation
  is not checked to exist or to be a relation, as link ends are not: an edge with a missing relation is drawn
  undefined.
- **The map is SVG with layouts of its own,** with no graph library: a force-directed layout for any map, and a
  layered one for a map whose relations form a hierarchy, such as 親 → 子 for a family tree, ranked along the edges
  with cycles broken. The layouts are pure functions with specs.
- **Left for later** (added to `docs/TODO.md`): qualifiers on aliases (language, abbreviation, full name), qualifiers
  on relations such as a period of validity (a link as a link end), relations composed of others (叔母 = 親の姉妹),
  and saving a map as a view of its own.

## Steps

- [x] Domain: move the link kinds `refersTo` and `describedBy` from `@/web/notes` to `@/core/domain/link`, and add
      `relation`, `inverseOf` and `subRelationOf`, and `relationKind` for referents. `relation?: ReferentId` on
      `LinkState` and on `create`; `relabel` (`{ relation?: ReferentId }`, event `relabeled`) to set or clear it; a self
      link allowed for `inverseOf`. Specs, and the Typia validator accepts the new commands.
- [x] Read model: `RelationGraph` in `@/core/domain/readModel`: the subject of each link, the edges stated by links
      (subject, relation, object, link), the inverse of each relation, the derived inverse edges, the sub-relations of
      a relation, and the subgraph over a set of relations around a referent to a given depth. Specs, including the
      example of Aさん, Bさん, 父親, 親 and 子, a symmetric relation, a missing inverse, a cycle of `subRelationOf`, and a
      span with no subject.
- [x] Discovery: `linksLabeled` in `DiscoveryIndex`, following `created`, `relabeled` and `deleted`. Specs.
- [x] Web lookups (`@/web/notes`): `Annotate.toExisting` and `toNewTopic` take an optional relation; `Annotate`
      gains the commands that create a relation, and that define an inverse or a super-relation of a relation; the
      candidate relations for a label; `Referents.related` groups relations by relation and adds the derived ones.
      Specs.
- [x] Layouts (`@/web/graph`): force-directed and layered, over nodes and edges, deterministic for a given input.
      Specs.
- [x] UI, the map (`RelationMap`): SVG nodes labeled with the referents' labels and edges with the relations' labels,
      derived edges dashed, undefined relations as 「未定」 in the warning color. Choosing the relations to draw (with
      their sub-relations), the referent to center on and the depth, and the layout. Clicking a node opens the
      referent's detail view; clicking an edge opens the link's source. A map of the workspace from `ClientPane`.
- [x] UI, editing: the annotate panel picks a relation for the annotation (an existing one by label and alias, or a
      new one), and says when the span has no subject. While a span with a relation is annotated or selected, or its
      mark is hovered, a side panel beside `SectionView` shows the map around its subject at depth 1: Aさん -(父親)->
      Bさん, and Bさん -(未定)-> Aさん until an inverse is defined, with the action to define it (pick or create the
      inverse relation, or a super-relation that has one). The detail view lists relations by relation, derived ones
      included, and sets or clears the relation of a link.
- [x] Seed: a few people and relations (父親, 母親, 親, 子, 兄弟, 血縁, 友人) and concepts of the OSI reference model, so the
      family tree, the chart of people and the map of concepts can be tried.
- [x] Tests and documents: e2e tests of the flows, and `docs/ARCHITECTURE.md`, `docs/Glossary.md`,
      `docs/requirements.md` and `docs/TODO.md`.
- [x] Verify: `pnpm lint`, `pnpm test`, `pnpm --filter @/web build`, and `pnpm test:e2e`.

## Test Cases

- In the details of Aさん, 「B」 linked to Bさん with 父親 gives the edge Aさん -(父親)-> Bさん, stated by that link.
- With 父親 ⊂ 親 and 親 `inverseOf` 子, the derived edge is Bさん -(子)-> Aさん; with no inverse it is Bさん -(undefined)->
  Aさん; with 兄弟 `inverseOf` 兄弟, Aさん -(兄弟)-> Cさん derives Cさん -(兄弟)-> Aさん.
- The map over 血縁 includes 父親 and 母親 and leaves out 友人; a cycle of `subRelationOf` ends.
- A span with a relation in a document of the workspace states no edge.
- Relabeling or deleting a link changes the graph and the answer of `linksLabeled`.
- e2e: annotating 「B」 in the details of Aさん as Bさん with 父親 opens the side panel with the edge and the undefined
  inverse in both panes; defining 子 as the inverse of the parent relation shows Bさん -(子)-> Aさん; the map of the
  workspace over 血縁 shows the seeded family as a layered tree.

## Results

- `pnpm lint` and `pnpm test` (36 files, 239 tests) pass, and `pnpm --filter @/web build` bundles the page. The two
  e2e tests of relations pass; of the others, the tooltip refreshed after the grace period fails when the whole suite
  runs in parallel, as it does on the commit before this plan, and passes alone.
- Typia's validators are written into the modules that call it, but Vitest cached a module by its own source, so a
  changed command type kept its old validator. The Typia plugin now keeps such modules out of Vitest's cache.
- Relations are seeded on request: seeded at start, their streams slowed every pane at its default latency of 300 ms
  past the timeouts of the other e2e tests.
- The force layout lays out each connected group alone and packs the groups in rows: with one layout for all, the
  repulsion pushed groups that share no edge out of view.
- The detail view lists a referent's relations from the graph, with a select to relabel each stated one, in place of
  grouping them in `Referents.related`, which keeps the links that state no relation.
- Building the map of a workspace takes one round trip after another (referents, relations, links, then the streams up
  to each subject), so at 300 ms it fills in over several seconds.
