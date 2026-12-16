import { DomainEntity } from "../es/DomainEntity";

/**
 * The roles granted on one scope, such as a workspace or a document, by user ID. Its stream is named by the scope's
 * ID, so any ID can become a scope.
 */
export type AccessState<R extends string> = { scope: string; grants: Readonly<Record<string, R>> };

export type AccessError = { kind: "lastOwner"; user: string } | { kind: "notGranted"; user: string };

/** The payloads of the events of an access stream. */
export type AccessEvents<R extends string> = {
  opened: { scope: string; owner: string };
  granted: { user: string; role: R };
  revoked: { user: string };
};

/**
 * The access aggregate for roles of type `R`, where `owner` is the role that grants and revokes. A scope always keeps
 * an owner: the rule holds at once here, unlike the checks of an authorizer, which read an eventually consistent index.
 * @example
 * ```ts
 * const Access = createAccess<"viewer" | "owner">("owner");
 * ```
 */
export const createAccess = <R extends string>(owner: R) => {
  const owners = (grants: Readonly<Record<string, R>>) =>
    Object.entries(grants).filter(([, role]) => role === owner).map(([user]) => user);

  const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
    opened: apply<AccessEvents<R>["opened"], AccessState<R>>(({ event }) => ({
      scope: event.payload.scope,
      grants: { [event.payload.owner]: owner } as Record<string, R>,
    })),
  }))((define) => ({
    /** Starts granting on `scope`, with `owner` as its first owner. */
    open: define.handle<AccessEvents<R>["opened"], ["opened"]>()(({ command }) => ({
      ok: true,
      events: [{ kind: "opened", payload: command.payload }],
    })),
  }));

  const Present = DomainEntity.on<AccessState<R>>()(({ apply }) => ({
    granted: apply<AccessEvents<R>["granted"]>(({ state, event }) => ({
      ...state,
      grants: { ...state.grants, [event.payload.user]: event.payload.role },
    })),
    revoked: apply<AccessEvents<R>["revoked"]>(({ state, event }) => {
      const { [event.payload.user]: _revoked, ...grants } = state.grants;
      return { ...state, grants };
    }),
  }))((define) => {
    const leavesNoOwner = (state: AccessState<R>, user: string) =>
      state.grants[user] === owner && owners(state.grants).length === 1;
    return {
      /** Gives `user` the role `role` on the scope, in place of the one they had. */
      grant: define.handle<AccessEvents<R>["granted"], ["granted"]>()<AccessError>(({ state, command }) => {
        const { user, role } = command.payload;
        if (role !== owner && leavesNoOwner(state, user)) return { ok: false, error: { kind: "lastOwner", user } };
        return { ok: true, events: [{ kind: "granted", payload: command.payload }] };
      }),
      revoke: define.handle<AccessEvents<R>["revoked"], ["revoked"]>()<AccessError>(({ state, command }) => {
        const { user } = command.payload;
        if (!(user in state.grants)) return { ok: false, error: { kind: "notGranted", user } };
        if (leavesNoOwner(state, user)) return { ok: false, error: { kind: "lastOwner", user } };
        return { ok: true, events: [{ kind: "revoked", payload: command.payload }] };
      }),
    };
  });

  return DomainEntity.combine({
    parts: { absent: Absent, present: Present },
    getKind: (state) => (state === undefined ? "absent" : "present"),
  });
};
