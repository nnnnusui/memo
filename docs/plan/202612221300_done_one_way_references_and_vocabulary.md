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
- **A reference is a field when it is single-valued and says what the thing is or where it belongs:** a referent's
  kind and parent, a link's relation, a block's style. Every other relation between referents is a link:
  many-valued, changed without touching either end, and annotated like any other. A parent held as a link would let a
  referent have several parents or a cycle; a kind held as a link would leave `handle` unable to tell a comment from a
  topic. User-defined types and their fields, when there are any, are links, such as one of the relation 生年月日.
- **The domain stands alone.** It holds nothing for access control, which follows its events and is put before
  `handle` from outside; what the domain needs checked across aggregates, it checks itself.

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
  referent's ID (`Details.of`: the referent's UUID v7 with its version digit made 8), so the referent holds no
  `details` and the document no `parent`.
  `describe`, `described` and `alreadyDescribed` go; the policy no longer checks `notDetails` and `detailsTaken`.
  Whether a referent has details is whether its document exists.
- **A text chunk's document and a document's blocks stay, as two facts.** `TextChunk.document` is membership: set
  once, the scope access control checks. `Document.blocks` is order, which needs one aggregate to keep a heading first
  and a chunk in one block. The policy keeps checking that a block names only a text chunk of its own document. Order
  held on each chunk, as a fractional index, would remove the list but split those invariants across aggregates. The
  check that a block names a chunk of its own document is a domain check (see below).

### Where a text end is now

- **A text end keeps the text chunk it was selected in, and no aggregate rewrites it.** The relation graph, the web
  client's relations and the domain check read it as well as access control, so it is not dropped: it is where the
  mention was made. Where the end is now is found from it by following the moved-out tombstones of its start, each of
  which names the chunk it moved to (`Placement.trail`); a character is placed once per chunk, so the trail ends. The
  relation graph finds the subject of a span from the chunk that holds it now, and the web client retains the chunks
  on the trail; a tooltip reads the chunk its mark is shown in.
- **Access control keeps a link's scope at the chunk its text end was selected in,** as it reads the access index only
  and the scope tree has one parent per node; where text moved to another document is the open question of read
  permissions.
- **A link end is a text span or a referent.** The document end goes: every document is the details of a referent,
  so it named what a referent end names, and nothing created one.

### Checks across aggregates in the domain

- The checks that read another aggregate are domain rules, and move from the policy into the domain as pure functions
  given a loader: a block names a text chunk of its own document, and a text end is visible in a chunk. The command bus
  takes them as a hook of its own, run before `handle` and after `authorize`, so the policy decides roles only, and the
  authorizer is given no loader.

### Checked identities

- Every ID a client sends is a UUID, so no one claims an ID the system derives. The domain's ID types become Typia's
  `Format<"uuid">` in `SentPayload`, which unbrands a payload, so the validators of the aggregates check the IDs in
  payloads; the command bus checks the ID of the target, which no aggregate's validator sees, as `@/shared` defines an
  ID as a UUID (`Id.is`). A command's ID in its metadata is not checked, as a process sends commands with IDs derived
  from what it reacts to, such as `<move>/place`; the bus refuses a command ID that is not a UUID from any actor but
  the system, so no client claims the ID of a command a process will send, which the bus would answer as done.

## Open questions

- Inline styles, links from a span to a style, are not built yet: when they are, a link end names a `StyleRef` or the
  link holds one, as no system style is a referent.

## Steps

1. Add `model/Vocabulary.ts`: closed kinds of referent and link, and `StyleRef` for blocks and lines.
2. Split the referent aggregate into a part per state, after a spike on sharing the common commands.
3. Derive the ID of a referent's details: remove `details`, `describe` and `Document.parent`, and update the policy,
   the access index, the name index, the web client, the seed and the tests.
4. Find where a text end is now by following moved-out tombstones from its chunk, drop the document end, and refuse a
   client's command ID that is not a UUID.
5. Move the checks across aggregates into the domain, run by a hook of the command bus.
6. Check IDs as UUIDs: Typia tags on the domain's ID types, and the target's ID in the command bus.
7. Write the membership and order of text chunks into the doc comments of `Document` and `TextChunk`, and update
   `docs/requirements.md` (the rules above, referent typing), `docs/ARCHITECTURE.md` and its diagram, and the Glossary.
