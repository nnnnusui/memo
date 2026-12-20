import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { AliasId, DocumentId, ReferentId, WorkspaceId } from "../id";

/**
 * Anything a link can point at: a topic, a comment, a real thing, a point in time, a place, a tag, a style.
 *
 * `kind` is free text for now, such as `"topic"`, `"comment"` or `"tag"`; whether kinds become user-defined types with
 * fields is open. `asRelation` marks a topic as a relation, such as 父親 or 出身大学, which links are labeled with, so
 * that one concept is both a topic and a relation; its properties, such as its inverse, are links of the kinds
 * `inverseOf` and `subRelationOf` to other relations. Aliases have their own IDs so that a link can name the alias a
 * text uses. Details are not part of the referent: they are the document `details` names, which names the referent as
 * its parent, so they are text like any other. A referent is named by its `label`, which is optional, as a section's
 * or a memo's name comes from its body.
 *
 * A comment is promoted one way, to a topic of its workspace. A topic is marked as a relation, and unmarked again: the
 * links labeled with it are not checked here, so the client unmarks one only once none use it.
 */
export type ReferentState = {
  id: ReferentId;
  kind: string;
  label?: string;
  /**
   * The name the system derives from the body of its details, written by the process of derived names, so lists show
   * a referent without a label without reading its body.
   */
  derivedName?: string;
  parent: ReferentParent;
  details?: DocumentId;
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
 * The kind of a referent that is a page of its workspace, a memo: its details are its text, whose heading block is its
 * title, so it needs no label.
 * Its text is written as editors write a document, and the spans in it state no relation from it.
 */
export const memoKind = "memo";

/**
 * The kind of a referent that is a part of a document, headed or not, such as a chapter or a break between scenes: its
 * details are its body, embedded in the document it belongs to, its parent, whose roles it inherits.
 */
export const sectionKind = "section";

/** Whether `referent` is a relation: a topic marked as one. */
export const isRelation = (referent: Pick<ReferentState, "asRelation">): boolean => referent.asRelation === true;

/**
 * What a referent belongs to: a workspace, or a document, the one a comment annotates or the one a section is first
 * embedded in.
 */
export type ReferentParent = { kind: "workspace"; id: WorkspaceId } | { kind: "document"; id: DocumentId };

type CreatePayload = { id: ReferentId; kind: string; label?: string; parent: ReferentParent; details?: DocumentId };

/**
 * Why a command on a referent is refused. `notComment`: only a comment is promoted to a topic. `notTopic`: only a topic
 * is marked as a relation. `alreadyRelation`: the topic is marked already. `notRelation`: the referent is not marked.
 * `alreadyDescribed`: the referent has details already. `notPart`: the referent does not belong to the document.
 */
export type ReferentError
  = | { kind: "deleted" }
    | { kind: "emptyLabel" }
    | { kind: "aliasNotFound"; alias: AliasId }
    | { kind: "notComment" }
    | { kind: "notTopic" }
    | { kind: "alreadyRelation" }
    | { kind: "notRelation" }
    | { kind: "alreadyDescribed" }
    | { kind: "notPart" };

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<CreatePayload, ReferentState>(({ event }) => ({
    ...event.payload,
    aliases: {},
    deleted: false,
  })),
}))((define) => ({
  create: define.handle<CreatePayload, ["created"]>()<ReferentError>(({ command }) =>
    command.payload.label?.trim() === ""
      ? { ok: false, error: { kind: "emptyLabel" } }
      : { ok: true, events: [{ kind: "created", payload: command.payload }] }),
}));

const Present = DomainEntity.on<ReferentState>()(({ apply }) => ({
  renamed: apply<{ label: string }>(({ state, event }) => ({ ...state, label: event.payload.label })),
  unlabeled: apply<Record<string, never>>(({ state }) => {
    const { label: _label, ...rest } = state;
    return rest;
  }),
  nameDerived: apply<{ name: string | null }>(({ state, event }) => {
    const { derivedName: _old, ...rest } = state;
    return event.payload.name === null ? rest : { ...rest, derivedName: event.payload.name };
  }),
  described: apply<{ details: DocumentId }>(({ state, event }) => ({ ...state, details: event.payload.details })),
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
  /** Takes the label off, so the referent is named by its body, or by its kind. */
  unlabel: define.handle<Record<string, never>, ["unlabeled"]>()<ReferentError>(({ state }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    return { ok: true, events: [{ kind: "unlabeled", payload: {} }] };
  }),
  /** Sets the name derived from the body of its details, or clears it with `null`; sent by the system only. */
  deriveName: define.handle<{ name: string | null }, ["nameDerived"]>()<ReferentError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    return { ok: true, events: [{ kind: "nameDerived", payload: command.payload }] };
  }),
  /** Gives a referent that has none its details, the document `details`, which is then created under it. */
  describe: define.handle<{ details: DocumentId }, ["described"]>()<ReferentError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (state.details !== undefined) return { ok: false, error: { kind: "alreadyDescribed" } };
    return { ok: true, events: [{ kind: "described", payload: command.payload }] };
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
  /**
   * Deletes the referent when it belongs to `document`, such as a section whose embed was removed from the document it
   * belongs to; one that belongs elsewhere is refused with `notPart`, and stays.
   */
  deleteAsPartOf: define.handle<{ document: DocumentId }, ["deleted"]>()<ReferentError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (state.parent.kind !== "document" || state.parent.id !== command.payload.document) {
      return { ok: false, error: { kind: "notPart" } };
    }
    return { ok: true, events: [{ kind: "deleted", payload: {} }] };
  }),
}));

/** The referent aggregate. */
export const Referent = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
