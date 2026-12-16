import { DomainEntity } from "../es/DomainEntity";

/**
 * The groups a role can be granted to besides named users: `everyone`, which includes readers who are not signed in,
 * and `signedIn`, every signed-in user. They are kept apart from user grants, so no user name can stand for one.
 */
export type Group = "everyone" | "signedIn";

export const groups: readonly Group[] = ["everyone", "signedIn"];

/**
 * The roles granted on one scope, such as a workspace or a document, by user ID and by group. Its stream is named by
 * the scope's ID, so any ID can become a scope.
 */
export type AccessState<R extends string> = {
  scope: string;
  grants: Readonly<Record<string, R>>;
  groups: Readonly<Partial<Record<Group, R>>>;
};

export type AccessError
  = | { kind: "lastOwner"; user: string }
    | { kind: "notGranted"; user: string }
    | { kind: "groupOwner"; group: Group }
    | { kind: "groupNotGranted"; group: Group }
    | { kind: "unknownGroup"; group: string };

/** The payloads of the events of an access stream. */
export type AccessEvents<R extends string> = {
  opened: { scope: string; owner: string };
  granted: { user: string; role: R };
  revoked: { user: string };
  groupGranted: { group: Group; role: R };
  groupRevoked: { group: Group };
};

/**
 * The access aggregate for roles of type `R`, where `owner` is the role that grants and revokes. A scope always keeps
 * an owner, and a group never is one: the rules hold at once here, unlike the checks of an authorizer, which read an
 * eventually consistent index.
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
      groups: {},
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
    groupGranted: apply<AccessEvents<R>["groupGranted"]>(({ state, event }) => ({
      ...state,
      groups: { ...state.groups, [event.payload.group]: event.payload.role },
    })),
    groupRevoked: apply<AccessEvents<R>["groupRevoked"]>(({ state, event }) => {
      const { [event.payload.group]: _revoked, ...rest } = state.groups;
      return { ...state, groups: rest };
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
      /** Gives every member of `group` the role `role` on the scope, in place of the one the group had. */
      grantGroup: define.handle<AccessEvents<R>["groupGranted"], ["groupGranted"]>()<AccessError>(({ command }) => {
        const { group, role } = command.payload;
        if (!groups.includes(group)) return { ok: false, error: { kind: "unknownGroup", group } };
        if (role === owner) return { ok: false, error: { kind: "groupOwner", group } };
        return { ok: true, events: [{ kind: "groupGranted", payload: command.payload }] };
      }),
      revokeGroup: define.handle<AccessEvents<R>["groupRevoked"], ["groupRevoked"]>()<AccessError>(({ state, command }) => {
        const { group } = command.payload;
        if (!groups.includes(group)) return { ok: false, error: { kind: "unknownGroup", group } };
        if (state.groups[group] === undefined) return { ok: false, error: { kind: "groupNotGranted", group } };
        return { ok: true, events: [{ kind: "groupRevoked", payload: command.payload }] };
      }),
    };
  });

  return DomainEntity.combine({
    parts: { absent: Absent, present: Present },
    getKind: (state) => (state === undefined ? "absent" : "present"),
  });
};
