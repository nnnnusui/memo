# Memos and the notebook page

## Intent

Make the page of a workspace a referent like any other, a memo, so that memos and topics are listed, opened and
edited the same way, and build the page of a notepad on it: memos and topics on the left, the opened one in the middle,
and the relation map or a topic's detail on the right. The prototype of side-by-side clients stays as it is.

## Decisions

- **A memo is a referent of kind `memo`** (`memoKind`), with a workspace as its parent. Its label is its title and its
  text is its details, created with it like those of a topic.
- **Every document is the details of a referent**: `DocumentParent` keeps only `referent`. A workspace holds referents,
  and through them documents; the workspace's page of the prototype becomes a memo.
- **A memo's text needs editor**: writing in the details of a memo needs editor, as the text of a document did, while
  the details of other referents keep needing annotator. Creating a memo needs editor on its workspace; its other
  referent commands, such as renaming it, keep the rules of referents.
- **A memo is the subject of the spans in its text**, so what a memo mentions shows among the mentions of the topic,
  but no relation is stated from a memo: the annotate panel and the tooltip offer no relation when the subject is a
  memo.
- **Memos are not candidates by default**: the candidates of a span leave out `memo` and `comment` by a default list of
  kinds, which a later filter of the candidates replaces. The domain allows a link to a memo.
- **The relation map leaves memos out by default**, with a choice to draw them and the mentions they make.
- **The notebook page is the top page** (`/`), and the prototype moves to `/#/prototype`; the app picks the page by the
  hash, as the build is a static shell with no server routing. The notebook page runs its own `LocalServer` with the
  same seed, signed in as A, the owner.
- **Layout of the notebook page**:
  - left: the memos of the workspace above, with a button to add one, and the topics below, both from
    `referentsOf` split by kind;
  - middle: the opened referent, a memo or a topic, as its title and its details' `SectionView`s;
  - right, optional: the relation map, or the detail view of the topic opened from the text.

## Not in this plan

- Sharing one memo: the roles are granted on documents, while the label of a memo, as of any referent, is in its
  workspace's scope, so a reader granted only the document sees the text but not the memo in the list. Granting roles on
  a referent, as the glossary foresees for any ID, goes to `docs/TODO.md`.
- Filtering the candidates and the lists by kind in the UI.

## Steps

1. Domain and policy: `memoKind`; `DocumentParent` with `referent` only; `writeRole` and `referent.create` of kind
   `memo` need editor; specs of the policy, the scope tree and the aggregates updated.
2. Client model: `Annotate.newMemo`; the default kinds left out of the candidates; no relation offered from a memo
   subject; the prototype's seed writes its note as a memo; the kind shown as メモ in the detail view, the tooltip and
   the search.
3. Relation map: memos left out by default, with the choice to draw them.
4. Pages: the hash picks the notebook page or the prototype; the notebook page with its three columns.
5. E2E: the prototype tests at `/#/prototype`; tests of the notebook page (add a memo, write and annotate it, open a
   topic, show the map).
6. Docs: `docs/ARCHITECTURE.md`, the Glossary, `docs/requirements.md` and `docs/TODO.md`.
