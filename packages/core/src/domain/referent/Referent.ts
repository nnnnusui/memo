import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { AliasId, DocumentId, ReferentId, WorkspaceId } from "../id";

/**
 * Anything a link can point at: a topic, a comment, a real thing, a point in time, a place, a tag, a style.
 *
 * `kind` is free text for now, such as `"topic"`, `"comment"` or `"tag"`; whether kinds become user-defined types with
 * fields is open. `asRelation` marks a topic as a relation, such as 父親 or 出身大学, which links are labeled with, so
 * that one concept is both a topic and a relation; its properties, such as its inverse, are links of the kinds
 * `inverseOf` and `subRelationOf` to other relations. Aliases have their own IDs so that a link can name the alias a
 * text uses. Details are not part of the referent: they are a document that a `describedBy` link from the referent
 * points at, so they are text like any other.
 *
 * A comment is promoted one way, to a topic of its workspace. A topic is marked as a relation, and unmarked again: the
 * links labeled with it are not checked here, so the client unmarks one only once none use it.
 */
export type ReferentState = {
  id: ReferentId;
  kind: string;
  label: string;
  parent: ReferentParent;
  aliases: Readonly<Record<AliasId, string>>;
  asRelation?: true;
  deleted: boolean;
};

/** The kind of a referent that a span is about, such as a term or a subject. */
export const topicKind = "topic";

/**
 * The kind of a referent that holds a comment in its details. Access control treats it apart: a commenter may create
 * one, and its creator may change it.
 */
export const commentKind = "comment";

/**
 * The kind of a referent that is a page of its workspace, a memo: its label is its title and its details are its text.
 * Its text is written as editors write a document, and the spans in it state no relation from it.
 */
export const memoKind = "memo";

/** Whether `referent` is a relation: a topic marked as one. */
export const isRelation = (referent: Pick<ReferentState, "asRelation">): boolean => referent.asRelation === true;

/** What a referent belongs to: a workspace, or for a comment, the document of the span it annotates. */
export type ReferentParent = { kind: "workspace"; id: WorkspaceId } | { kind: "document"; id: DocumentId };

type CreatePayload = { id: ReferentId; kind: string; label: string; parent: ReferentParent };

/**
 * Why a command on a referent is refused. `notComment`: only a comment is promoted to a topic. `notTopic`: only a topic
 * is marked as a relation. `alreadyRelation`: the topic is marked already. `notRelation`: the referent is not marked.
 */
export type ReferentError
  = | { kind: "deleted" }
    | { kind: "emptyLabel" }
    | { kind: "aliasNotFound"; alias: AliasId }
    | { kind: "notComment" }
    | { kind: "notTopic" }
    | { kind: "alreadyRelation" }
    | { kind: "notRelation" };

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<CreatePayload, ReferentState>(({ event }) => ({
    ...event.payload,
    aliases: {},
    deleted: false,
  })),
}))((define) => ({
  create: define.handle<CreatePayload, ["created"]>()<ReferentError>(({ command }) =>
    command.payload.label.trim() === ""
      ? { ok: false, error: { kind: "emptyLabel" } }
      : { ok: true, events: [{ kind: "created", payload: command.payload }] }),
}));

const Present = DomainEntity.on<ReferentState>()(({ apply }) => ({
  renamed: apply<{ label: string }>(({ state, event }) => ({ ...state, label: event.payload.label })),
  aliasAdded: apply<{ alias: AliasId; text: string }>(({ state, event }) => ({
    ...state,
    aliases: { ...state.aliases, [event.payload.alias]: event.payload.text },
  })),
  aliasRemoved: apply<{ alias: AliasId }>(({ state, event }) => {
    const { [event.payload.alias]: _removed, ...aliases } = state.aliases;
    return { ...state, aliases };
  }),
  promoted: apply<{ parent: { kind: "workspace"; id: WorkspaceId } }>(({ state, event }) =>
    ({ ...state, kind: topicKind, parent: event.payload.parent })),
  markedAsRelation: apply<Record<string, never>>(({ state }) => ({ ...state, asRelation: true })),
  unmarkedAsRelation: apply<Record<string, never>>(({ state }) => {
    const { asRelation: _mark, ...rest } = state;
    return rest;
  }),
  deleted: apply<Record<string, never>>(({ state }) => ({ ...state, deleted: true })),
}))((define) => ({
  rename: define.handle<{ label: string }, ["renamed"]>()<ReferentError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (command.payload.label.trim() === "") return { ok: false, error: { kind: "emptyLabel" } };
    return { ok: true, events: [{ kind: "renamed", payload: command.payload }] };
  }),
  addAlias: define.handle<{ alias: AliasId; text: string }, ["aliasAdded"]>()<ReferentError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    return { ok: true, events: [{ kind: "aliasAdded", payload: command.payload }] };
  }),
  removeAlias: define.handle<{ alias: AliasId }, ["aliasRemoved"]>()<ReferentError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    const { alias } = command.payload;
    if (!(alias in state.aliases)) return { ok: false, error: { kind: "aliasNotFound", alias } };
    return { ok: true, events: [{ kind: "aliasRemoved", payload: command.payload }] };
  }),
  /**
   * Promotes a comment to a topic of `parent`, the workspace that holds the commented document, which the policy
   * checks. Its details, aliases and the annotation that points at it stay.
   */
  promote: define.handle<{ parent: { kind: "workspace"; id: WorkspaceId } }, ["promoted"]>()<ReferentError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (state.kind !== commentKind) return { ok: false, error: { kind: "notComment" } };
    return { ok: true, events: [{ kind: "promoted", payload: command.payload }] };
  }),
  /** Marks a topic as a relation, which links may then be labeled with. */
  markAsRelation: define.handle<Record<string, never>, ["markedAsRelation"]>()<ReferentError>(({ state }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (state.kind !== topicKind) return { ok: false, error: { kind: "notTopic" } };
    if (state.asRelation) return { ok: false, error: { kind: "alreadyRelation" } };
    return { ok: true, events: [{ kind: "markedAsRelation", payload: {} }] };
  }),
  /** Takes the relation mark off a topic, which is then a topic only. */
  unmarkAsRelation: define.handle<Record<string, never>, ["unmarkedAsRelation"]>()<ReferentError>(({ state }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (!state.asRelation) return { ok: false, error: { kind: "notRelation" } };
    return { ok: true, events: [{ kind: "unmarkedAsRelation", payload: {} }] };
  }),
  delete: define.handle<Record<string, never>, ["deleted"]>()<ReferentError>(({ state }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    return { ok: true, events: [{ kind: "deleted", payload: {} }] };
  }),
}));

/** The referent aggregate. */
export const Referent = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
