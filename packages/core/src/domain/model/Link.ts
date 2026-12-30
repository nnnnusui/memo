import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { AliasId, LinkId, ReferentId, TextChunkId } from "../id";
import type { CharRef } from "./Piece";
import { LinkKind } from "./Vocabulary";

/**
 * `start` and `end` are inclusive, and are read in the current placement order. `chunk` is where the span was selected,
 * and is never rewritten: access control checks the actor's role there, and `Placement.trail` finds where the span is
 * now from there.
 */
export type LinkEnd
  = | { kind: "text"; chunk: TextChunkId; start: CharRef; end: CharRef }
    | { kind: "referent"; id: ReferentId; alias?: AliasId };

/**
 * Other aggregates are not checked: a link to a missing referent is rendered as plain text, and one whose relation is
 * missing states an undefined relation.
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

/** `relationMismatch`: a link of kind `relation` without a relation, or one of another kind with one. */
export type LinkError = { kind: "deleted" } | { kind: "notDeleted" } | { kind: "selfLink" } | { kind: "relationMismatch" };

type CreatePayload = { id: LinkId; kind: LinkKind; source: LinkEnd; target: LinkEnd; relation?: ReferentId };

const sameEnd = (a: LinkEnd, b: LinkEnd): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Only `inverseOf` may link an end to itself. */
const isSelfLink = (kind: LinkKind, source: LinkEnd, target: LinkEnd): boolean =>
  kind !== LinkKind.inverseOf && sameEnd(source, target);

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
  restored: apply<Record<string, never>>(({ state }) => ({ ...state, deleted: false })),
}))((define) => ({
  retarget: define.handle<{ target: LinkEnd }, ["retargeted"]>()<LinkError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (isSelfLink(state.kind, state.source, command.payload.target)) return { ok: false, error: { kind: "selfLink" } };
    return { ok: true, events: [{ kind: "retargeted", payload: command.payload }] };
  }),
  resource: define.handle<{ source: LinkEnd }, ["resourced"]>()<LinkError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (isSelfLink(state.kind, command.payload.source, state.target)) return { ok: false, error: { kind: "selfLink" } };
    return { ok: true, events: [{ kind: "resourced", payload: command.payload }] };
  }),
  relabel: define.handle<{ relation: ReferentId }, ["relabeled"]>()<LinkError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (!fitsRelation(state.kind, command.payload.relation)) return { ok: false, error: { kind: "relationMismatch" } };
    return { ok: true, events: [{ kind: "relabeled", payload: command.payload }] };
  }),
  delete: define.handle<Record<string, never>, ["deleted"]>()<LinkError>(({ state }) =>
    state.deleted
      ? { ok: false, error: { kind: "deleted" } }
      : { ok: true, events: [{ kind: "deleted", payload: {} }] }),
  restore: define.handle<Record<string, never>, ["restored"]>()<LinkError>(({ state }) =>
    state.deleted
      ? { ok: true, events: [{ kind: "restored", payload: {} }] }
      : { ok: false, error: { kind: "notDeleted" } }),
}));

export const Link = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
