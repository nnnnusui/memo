import { Id } from "@/shared/type/struct/Id";

import { DomainEntity } from "../es/DomainEntity";

/**
 * The groups a role can be granted to besides named users: `everyone`, which includes readers who are not signed in,
 * and `signedIn`, every signed-in user. They are kept apart from user grants, so no user name can stand for one.
 */
export type Group = "everyone" | "signedIn";

export const groups: readonly Group[] = ["everyone", "signedIn"];

/** The ID of an access, which the assignments of the IDs it decides name. */
export const AccessId = Id.define("AccessId");
export type AccessId = typeof AccessId.type;

/**
 * An access: a set of grants by user and by group, shared by reference by every ID whose assignment names it (see
 * `createAssignment`), and the workspace it belongs to. Its stream is named by an ID of its own.
 */
export type AccessState<R extends string> = {
  workspace: Id;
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
  created: { workspace: Id; owner: string };
  granted: { user: string; role: R };
  revoked: { user: string };
  groupGranted: { group: Group; role: R };
  groupRevoked: { group: Group };
};

/**
 * The access aggregate for roles of type `R`, where `owner` is the role that grants and revokes. It is created with its
 * first owner, and always keeps an owner; a group never is one. Roles are granted to users and to groups, and a change
 * reaches every ID that names the access at once, as nothing copies its grants.
 * @example
 * ```ts
 * const Access = createAccess<"viewer" | "owner">("owner");
 * ```
 */
export const createAccess = <R extends string>(owner: R) => {
  type State = AccessState<R>;
  type Events = AccessEvents<R>;
  const owners = (grants: Readonly<Record<string, R>>) =>
    Object.entries(grants).filter(([, role]) => role === owner).map(([user]) => user);

  const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
    created: apply<Events["created"], State>(({ event }) => ({
      workspace: event.payload.workspace,
      grants: { [event.payload.owner]: owner },
      groups: {},
    })),
  }))((define) => ({
    /** Starts an access of `workspace`, with `owner` as its first owner. */
    create: define.handle<Events["created"], ["created"]>()(({ command }) => ({
      ok: true,
      events: [{ kind: "created", payload: command.payload }],
    })),
  }));

  const Present = DomainEntity.on<State>()(({ apply }) => ({
    granted: apply<Events["granted"]>(({ state, event }) => ({
      ...state,
      grants: { ...state.grants, [event.payload.user]: event.payload.role },
    })),
    revoked: apply<Events["revoked"]>(({ state, event }) => {
      const { [event.payload.user]: _revoked, ...grants } = state.grants;
      return { ...state, grants };
    }),
    groupGranted: apply<Events["groupGranted"]>(({ state, event }) => ({
      ...state,
      groups: { ...state.groups, [event.payload.group]: event.payload.role },
    })),
    groupRevoked: apply<Events["groupRevoked"]>(({ state, event }) => {
      const { [event.payload.group]: _revoked, ...rest } = state.groups;
      return { ...state, groups: rest };
    }),
  }))((define) => {
    const leavesNoOwner = (state: State, user: string) =>
      state.grants[user] === owner && owners(state.grants).length === 1;
    return {
      /** Gives `user` the role `role`, in place of the one they had. */
      grant: define.handle<Events["granted"], ["granted"]>()<AccessError>(({ state, command }) => {
        const { user, role } = command.payload;
        if (role !== owner && leavesNoOwner(state, user)) return { ok: false, error: { kind: "lastOwner", user } };
        return { ok: true, events: [{ kind: "granted", payload: command.payload }] };
      }),
      revoke: define.handle<Events["revoked"], ["revoked"]>()<AccessError>(({ state, command }) => {
        const { user } = command.payload;
        if (!(user in state.grants)) return { ok: false, error: { kind: "notGranted", user } };
        if (leavesNoOwner(state, user)) return { ok: false, error: { kind: "lastOwner", user } };
        return { ok: true, events: [{ kind: "revoked", payload: command.payload }] };
      }),
      /** Gives every member of `group` the role `role`, in place of the one the group had. */
      grantGroup: define.handle<Events["groupGranted"], ["groupGranted"]>()<AccessError>(({ command }) => {
        const { group, role } = command.payload;
        if (!groups.includes(group)) return { ok: false, error: { kind: "unknownGroup", group } };
        if (role === owner) return { ok: false, error: { kind: "groupOwner", group } };
        return { ok: true, events: [{ kind: "groupGranted", payload: command.payload }] };
      }),
      revokeGroup: define.handle<Events["groupRevoked"], ["groupRevoked"]>()<AccessError>(({ state, command }) => {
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
