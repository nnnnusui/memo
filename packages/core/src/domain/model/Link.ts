import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { AliasId, LinkId, ReferentId, TextChunkId } from "../id";
import type { CharRef } from "./Piece";
import { LinkKind } from "./Vocabulary";

/**
 * One end of a link: a span of text, or a referent. A text end refers to characters by piece and offset, so it stays
 * valid however the text moves; its span is read in the current placement order, from `start` to `end`, both
 * inclusive. Its `chunk` is where the mention was made, the chunk the span was selected in when the end was set, and
 * is never rewritten: access control checks the actor's role there, and where the span is now is found from it by the
 * moved-out tombstones of `start` (`Placement.trail`). A document is no end, as each is the details of a referent,
 * which a referent end names.
 */
export type LinkEnd
  = | { kind: "text"; chunk: TextChunkId; start: CharRef; end: CharRef }
    | { kind: "referent"; id: ReferentId; alias?: AliasId };

/**
 * The one structure for annotations, marks, tags and relations: a typed link from a source to a target.
 *
 * `kind` is one of the closed set of `LinkKind`, what the system makes of the link. `relation` labels a link of kind
 * `relation`, and only one, with the relation it states, a topic marked as a relation, such as 父親: the system's
 * meaning stays in `kind`, so a user who renames or deletes a relation cannot break it. Holding relations only on
 * links between two referents keeps those of a pair in one place, however many spans mention one from the other.
 * References to other aggregates are not checked here: a link to a missing referent is rendered as plain text, and a
 * link whose relation is missing states an undefined relation.
 * @example
 *   // 「あの時」 in a novel points at the point in the timeline when the book was burned
 *   { kind: "refersTo", source: { kind: "text", chunk, start, end }, target: { kind: "referent", id: bookBurnedAt } }
 *   // Bさん is the father of Aさん
 *   { kind: "relation", source: { kind: "referent", id: a }, target: { kind: "referent", id: b }, relation: father }
 */
export type LinkState = {
  id: LinkId;
  kind: LinkKind;
  source: LinkEnd;
  target: LinkEnd;
  relation?: ReferentId;
  deleted: boolean;
};

/**
 * Why a command on a link is refused. `relationMismatch`: a link of kind `relation` without a relation, or one of
 * another kind with one.
 */
export type LinkError = { kind: "deleted" } | { kind: "selfLink" } | { kind: "relationMismatch" };

type CreatePayload = { id: LinkId; kind: LinkKind; source: LinkEnd; target: LinkEnd; relation?: ReferentId };

const sameEnd = (a: LinkEnd, b: LinkEnd): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Whether a link of `kind` from `source` to `target` links an end to itself, which only `inverseOf` may do. */
const isSelfLink = (kind: LinkKind, source: LinkEnd, target: LinkEnd): boolean =>
  kind !== LinkKind.inverseOf && sameEnd(source, target);

/** Whether a link of `kind` may be labeled `relation`: one of kind `relation` must be, and no other may. */
const fitsRelation = (kind: LinkKind, relation: ReferentId | undefined): boolean =>
  (kind === LinkKind.relation) === (relation !== undefined);

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<CreatePayload, LinkState>(({ event }) => ({ ...event.payload, deleted: false })),
}))((define) => ({
  create: define.handle<CreatePayload, ["created"]>()<LinkError>(({ command }) => {
    const { kind, source, target, relation } = command.payload;
    if (isSelfLink(kind, source, target)) return { ok: false, error: { kind: "selfLink" } };
    if (!fitsRelation(kind, relation)) return { ok: false, error: { kind: "relationMismatch" } };
    return { ok: true, events: [{ kind: "created", payload: command.payload }] };
  }),
}));

const Present = DomainEntity.on<LinkState>()(({ apply }) => ({
  retargeted: apply<{ target: LinkEnd }>(({ state, event }) => ({ ...state, target: event.payload.target })),
  resourced: apply<{ source: LinkEnd }>(({ state, event }) => ({ ...state, source: event.payload.source })),
  relabeled: apply<{ relation: ReferentId }>(({ state, event }) => ({ ...state, relation: event.payload.relation })),
  deleted: apply<Record<string, never>>(({ state }) => ({ ...state, deleted: true })),
}))((define) => ({
  retarget: define.handle<{ target: LinkEnd }, ["retargeted"]>()<LinkError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (isSelfLink(state.kind, state.source, command.payload.target)) return { ok: false, error: { kind: "selfLink" } };
    return { ok: true, events: [{ kind: "retargeted", payload: command.payload }] };
  }),
  /** Changes the source, such as widening a mark to text typed at its boundary. */
  resource: define.handle<{ source: LinkEnd }, ["resourced"]>()<LinkError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (isSelfLink(state.kind, command.payload.source, state.target)) return { ok: false, error: { kind: "selfLink" } };
    return { ok: true, events: [{ kind: "resourced", payload: command.payload }] };
  }),
  /** Changes the relation a link of kind `relation` states. Deleting the link removes the relation. */
  relabel: define.handle<{ relation: ReferentId }, ["relabeled"]>()<LinkError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (!fitsRelation(state.kind, command.payload.relation)) return { ok: false, error: { kind: "relationMismatch" } };
    return { ok: true, events: [{ kind: "relabeled", payload: command.payload }] };
  }),
  delete: define.handle<Record<string, never>, ["deleted"]>()<LinkError>(({ state }) =>
    state.deleted
      ? { ok: false, error: { kind: "deleted" } }
      : { ok: true, events: [{ kind: "deleted", payload: {} }] }),
}));

/** The link aggregate. */
export const Link = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
