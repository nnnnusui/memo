import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { AliasId, EntityId } from "../id";

/**
 * Anything a link can point at: a term, a concept, a memo, a real thing, a point in time, a place, a tag, a style.
 *
 * `kind` is free text for now, such as `"term"`, `"memo"` or `"tag"`; whether kinds become user-defined types with
 * fields is open. Aliases have their own IDs so that a link can name the alias a text uses. Details are not part of the
 * entity: they are a document that a `describedBy` link from the entity points at, so they are text like any other.
 */
export type EntityState = {
  id: EntityId;
  kind: string;
  label: string;
  aliases: Readonly<Record<AliasId, string>>;
  deleted: boolean;
};

export type EntityError = { kind: "deleted" } | { kind: "emptyLabel" } | { kind: "aliasNotFound"; alias: AliasId };

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<{ id: EntityId; kind: string; label: string }, EntityState>(({ event }) => ({
    ...event.payload,
    aliases: {},
    deleted: false,
  })),
}))((define) => ({
  create: define.handle<{ id: EntityId; kind: string; label: string }, ["created"]>()<EntityError>(({ command }) =>
    command.payload.label.trim() === ""
      ? { ok: false, error: { kind: "emptyLabel" } }
      : { ok: true, events: [{ kind: "created", payload: command.payload }] }),
}));

const Present = DomainEntity.on<EntityState>()(({ apply }) => ({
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
  rename: define.handle<{ label: string }, ["renamed"]>()<EntityError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    if (command.payload.label.trim() === "") return { ok: false, error: { kind: "emptyLabel" } };
    return { ok: true, events: [{ kind: "renamed", payload: command.payload }] };
  }),
  addAlias: define.handle<{ alias: AliasId; text: string }, ["aliasAdded"]>()<EntityError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    return { ok: true, events: [{ kind: "aliasAdded", payload: command.payload }] };
  }),
  removeAlias: define.handle<{ alias: AliasId }, ["aliasRemoved"]>()<EntityError>(({ state, command }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    const { alias } = command.payload;
    if (!(alias in state.aliases)) return { ok: false, error: { kind: "aliasNotFound", alias } };
    return { ok: true, events: [{ kind: "aliasRemoved", payload: command.payload }] };
  }),
  delete: define.handle<Record<string, never>, ["deleted"]>()<EntityError>(({ state }) => {
    if (state.deleted) return { ok: false, error: { kind: "deleted" } };
    return { ok: true, events: [{ kind: "deleted", payload: {} }] };
  }),
}));

/** The entity aggregate. */
export const Entity = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
