import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { AliasId, DocumentId, ReferentId, WorkspaceId } from "../id";

/**
 * Anything a link can point at: a topic, a comment, a real thing, a point in time, a place, a tag, a style.
 *
 * `kind` is free text for now, such as `"topic"`, `"comment"`, `"relation"` or `"tag"`; whether kinds become user-defined types with
 * fields is open. Aliases have their own IDs so that a link can name the alias a text uses. Details are not part of the
 * referent: they are a document that a `describedBy` link from the referent points at, so they are text like any other.
 */
export type ReferentState = {
  id: ReferentId;
  kind: string;
  label: string;
  parent: ReferentParent;
  aliases: Readonly<Record<AliasId, string>>;
  deleted: boolean;
};

/** The kind of a referent that a span is about, such as a term or a subject. */
export const topicKind = "topic";

/**
 * The kind of a referent that names a relation, such as 父親 or 出身大学, which links are labeled with. Its properties,
 * such as its inverse, are links of the kinds `inverseOf` and `subRelationOf` to other relations.
 */
export const relationKind = "relation";

/**
 * The kind of a referent that holds a comment in its details. Access control treats it apart: a commenter may create
 * one, and its creator may change it.
 */
export const commentKind = "comment";

/** What a referent belongs to: a workspace, or for a comment, the document of the span it annotates. */
export type ReferentParent = { kind: "workspace"; id: WorkspaceId } | { kind: "document"; id: DocumentId };

type CreatePayload = { id: ReferentId; kind: string; label: string; parent: ReferentParent };

export type ReferentError = { kind: "deleted" } | { kind: "emptyLabel" } | { kind: "aliasNotFound"; alias: AliasId };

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
