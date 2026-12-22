# One-way references, closed kinds and identities

## Intent

Settle, before stored events pile up, the parts of the model whose shape is hard to change later: references held both
ways, and kinds mixed with IDs. Each fact is then held in one place, and the domain has one rule for what it names by
a field, by a link, by a kind or by an ID.

## Rules

- **An ID is the identity of an entity, and nothing else.** What the system does with a thing is its kind, never an ID
  of a special form: `ReferentId.from("heading")` makes a system style a referent that anyone who creates a referent
  with the ID `"heading"` would own and could rename or delete.
- **A kind is closed:** a literal union of what the system behaves on, such as the kinds of referent and of link. What
  users extend, such as relations and styles, is a vocabulary of referents, named by ID; where the system's and the
  users' meet, the reference is a tagged union of the two.
- **A reference between referents is a field when it is single-valued and the aggregate's own commands, or access
  control, need it when a command is handled:** a referent's parent and kind, a link's relation, a block's style.
  Every other relation between referents is a link: many-valued, changed without touching either end, and annotated
  like any other. A parent held as a link would let a referent have several parents or a cycle, and access control
  would need a read model to find a scope; a kind held as a link would leave `handle` unable to tell a comment from a
  topic. User-defined types and their fields, when there are any, are links, such as one of the relation 生年月日.

## Decisions

### Closed kinds and the system's styles

- `model/Vocabulary.ts` names what the system gives a meaning to, in place of `LinkKind.ts`, `Style.ts` and the
  constants in `Referent.ts`: the kinds of referent (`topic`, `comment`, `memo`, `section`) and of link (`refersTo`,
  `relation`, `inverseOf`, `subRelationOf`) as literal unions, and the system's styles (`heading`, `list`,
  `quote`).
- A style is `StyleRef = { kind: "system"; name: SystemStyle } | { kind: "referent"; id: ReferentId }`, in a block's
  style and in the kind of a line.
- `Link.relation` and `asRelation` stay: the kind of a link keeps what the system makes of it apart from which relation
  it states, which a user may rename or delete, and being a relation is a role of a topic, so one concept stays both.

### A part per kind of referent

- The referent aggregate is a `combine` of a part per state: `absent`, `topic`, `relation` (a topic marked as one),
  `comment`, `memo`, `section` and `deleted`. A command a state does not take is not in its part, and the bus refuses
  it as `unsupportedCommand`, so the checks `deleted`, `notComment`, `notTopic`, `alreadyRelation` and `notRelation`
  go; `notPart` stays in the section's part, as a section of another document is refused by it.
- The state is a union discriminated by `kind`, each with the parent it may have: a document for a comment or a section,
  a workspace for the others. `create` takes a payload per kind, so Typia refuses a section under a workspace before
  the policy reads it.
- The commands most kinds share, such as `rename`, the aliases and `deriveName`, are written once and given to each
  part. A spike settles how: a helper that spreads them into `on`, or a way in `DomainEntity` to join atoms of one
  state.
- Stored events keep their shape: only where they are applied and handled changes.

### References held both ways

- **A referent's details are found by its ID.** The ID of the document a referent is described by is derived from the
  referent's ID (`DocumentId.detailsOf`), so the referent holds no `details` and the document no `parent`.
  `describe`, `described` and `alreadyDescribed` go; the policy no longer checks `notDetails` and `detailsTaken`.
  Whether a referent has details is whether its document exists.
- **A text chunk's document and a document's blocks stay, as two facts.** `TextChunk.document` is membership: set
  once, the scope access control checks. `Document.blocks` is order, which needs one aggregate to keep a heading first
  and a chunk in one block. The policy keeps checking that a block names only a text chunk of its own document. Order
  held on each chunk, as a fractional index, would remove the list but split those invariants across aggregates.

### Checked identities

- Every ID a client sends is a UUID, so no one claims an ID the system derives. The domain's ID types carry Typia's
  `Format<"uuid">`, so the validators of the aggregates check the IDs in payloads; the command bus checks the ID of the
  target, which no aggregate's validator sees, as `@/shared` defines an ID as a UUID.

## Open questions

- Inline styles, links from a span to a style, are not built yet: when they are, a link end names a `StyleRef` or the
  link holds one, as no system style is a referent.
- The scheme of `DocumentId.detailsOf`: a suffix on the referent's ID, readable in logs and needing no dependency, or a
  UUID v5 of it. Decided in its step.
- Whether `UnbrandDeep` keeps Typia's tags, or the IDs of `SentCommand` need them added after unbranding. Decided in
  its step.

## Steps

1. Add `model/Vocabulary.ts`: closed kinds of referent and link, and `StyleRef` for blocks and lines.
2. Split the referent aggregate into a part per state, after a spike on sharing the common commands.
3. Derive the ID of a referent's details: remove `details`, `describe` and `Document.parent`, and update the policy,
   the access index, the name index, the web client, the seed and the tests.
4. Check IDs as UUIDs: Typia tags on the domain's ID types, and the target's ID in the command bus.
5. Write the membership and order of text chunks into the doc comments of `Document` and `TextChunk`, and update
   `docs/requirements.md` (the rules above, referent typing), `docs/ARCHITECTURE.md` and its diagram, and the Glossary.
