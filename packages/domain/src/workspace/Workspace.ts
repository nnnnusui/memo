import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { WorkspaceId } from "../id";

/**
 * The root scope of access control: the documents and referents of a group of people. Who may do what in it is kept
 * by the `Access` aggregate of its ID, not here.
 */
export type WorkspaceState = { id: WorkspaceId; name: string };

export type WorkspaceError = { kind: "emptyName" };

const named = (name: string) => name.trim() !== "";

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<{ id: WorkspaceId; name: string }, WorkspaceState>(({ event }) => event.payload),
}))((define) => ({
  create: define.handle<{ id: WorkspaceId; name: string }, ["created"]>()<WorkspaceError>(({ command }) =>
    named(command.payload.name)
      ? { ok: true, events: [{ kind: "created", payload: command.payload }] }
      : { ok: false, error: { kind: "emptyName" } }),
}));

const Present = DomainEntity.on<WorkspaceState>()(({ apply }) => ({
  renamed: apply<{ name: string }>(({ state, event }) => ({ ...state, name: event.payload.name })),
}))((define) => ({
  rename: define.handle<{ name: string }, ["renamed"]>()<WorkspaceError>(({ command }) =>
    named(command.payload.name)
      ? { ok: true, events: [{ kind: "renamed", payload: command.payload }] }
      : { ok: false, error: { kind: "emptyName" } }),
}));

/** The workspace aggregate. */
export const Workspace = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
