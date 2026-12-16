import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { Role } from "./Role";

/**
 * The roles granted on one scope, such as a workspace or a document, by user ID. Its stream is named by the scope's
 * ID, `access:{scopeId}`, so any ID can become a scope.
 *
 * A scope always keeps an owner: the rule holds at once here, unlike the checks of the policy, which read an
 * eventually consistent index.
 */
export type AccessState = { scope: string; grants: Readonly<Record<string, Role>> };

export type AccessError = { kind: "lastOwner"; user: string } | { kind: "notGranted"; user: string };

const owners = (grants: Readonly<Record<string, Role>>) =>
  Object.entries(grants).filter(([, role]) => role === "owner").map(([user]) => user);

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  opened: apply<{ scope: string; owner: string }, AccessState>(({ event }) => ({
    scope: event.payload.scope,
    grants: { [event.payload.owner]: "owner" },
  })),
}))((define) => ({
  /** Starts granting on `scope`, with `owner` as its first owner. */
  open: define.handle<{ scope: string; owner: string }, ["opened"]>()(({ command }) => ({
    ok: true,
    events: [{ kind: "opened", payload: command.payload }],
  })),
}));

const Present = DomainEntity.on<AccessState>()(({ apply }) => ({
  granted: apply<{ user: string; role: Role }>(({ state, event }) => ({
    ...state,
    grants: { ...state.grants, [event.payload.user]: event.payload.role },
  })),
  revoked: apply<{ user: string }>(({ state, event }) => {
    const { [event.payload.user]: _revoked, ...grants } = state.grants;
    return { ...state, grants };
  }),
}))((define) => {
  const leavesNoOwner = (state: AccessState, user: string) =>
    state.grants[user] === "owner" && owners(state.grants).length === 1;
  return {
    /** Gives `user` the role `role` on the scope, in place of the one they had. */
    grant: define.handle<{ user: string; role: Role }, ["granted"]>()<AccessError>(({ state, command }) => {
      const { user, role } = command.payload;
      if (role !== "owner" && leavesNoOwner(state, user)) return { ok: false, error: { kind: "lastOwner", user } };
      return { ok: true, events: [{ kind: "granted", payload: command.payload }] };
    }),
    revoke: define.handle<{ user: string }, ["revoked"]>()<AccessError>(({ state, command }) => {
      const { user } = command.payload;
      if (!(user in state.grants)) return { ok: false, error: { kind: "notGranted", user } };
      if (leavesNoOwner(state, user)) return { ok: false, error: { kind: "lastOwner", user } };
      return { ok: true, events: [{ kind: "revoked", payload: command.payload }] };
    }),
  };
});

/** The access aggregate. */
export const Access = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
