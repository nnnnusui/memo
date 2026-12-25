import { DomainEntity } from "../es/DomainEntity";

/**
 * The groups a role can be granted to besides named users: `everyone`, which includes readers who are not signed in,
 * and `signedIn`, every signed-in user. They are kept apart from user grants, so no user name can stand for one.
 */
export type Group = "everyone" | "signedIn";

export const groups: readonly Group[] = ["everyone", "signedIn"];

/**
 * The access of one ID, whatever its aggregate: the kind of the aggregate, the ID above it in the scope tree, whose
 * roles it inherits, the attributes `A` a project's rules read, such as a referent's kind, and the roles granted on it
 * by user and by group once it is `opened`. Its stream is named by the ID.
 */
export type AccessState<R extends string, A extends object = object> = {
  scope: string;
  kind: string;
  parent?: string;
  attributes: Partial<A>;
  opened: boolean;
  grants: Readonly<Record<string, R>>;
  groups: Readonly<Partial<Record<Group, R>>>;
};

export type AccessError
  = | { kind: "lastOwner"; user: string }
    | { kind: "notGranted"; user: string }
    | { kind: "groupOwner"; group: Group }
    | { kind: "groupNotGranted"; group: Group }
    | { kind: "unknownGroup"; group: string }
    | { kind: "alreadyOpened" }
    | { kind: "notOpened" };

/** The payloads of the events of an access stream. */
export type AccessEvents<R extends string, A extends object = object> = {
  attached: { scope: string; kind: string; parent?: string; attributes?: Partial<A> };
  reparented: { parent: string; attributes?: Partial<A> };
  opened: { scope: string; owner: string };
  granted: { user: string; role: R };
  revoked: { user: string };
  groupGranted: { group: Group; role: R };
  groupRevoked: { group: Group };
};

/**
 * The access aggregate for roles of type `R` and attributes `A`, where `owner` is the role that grants and revokes.
 *
 * - An ID's access is `attach`ed as its aggregate is created, and `reparent`ed when the ID moves in the scope tree,
 *   such as a comment promoted to a topic; both are what the application issues as effects of domain events.
 * - Roles are granted on an ID once it is `open`ed with its first owner, and from then on it always keeps an owner; a
 *   group never is one. An ID that is not opened inherits every role from above it.
 * @example
 * ```ts
 * const Access = createAccess<"viewer" | "owner", { referentKind: string }>("owner");
 * ```
 */
export const createAccess = <R extends string, A extends object = object>(owner: R) => {
  type State = AccessState<R, A>;
  type Events = AccessEvents<R, A>;
  const owners = (grants: Readonly<Record<string, R>>) =>
    Object.entries(grants).filter(([, role]) => role === owner).map(([user]) => user);
  const notOpened = { ok: false, error: { kind: "notOpened" } } as const;

  const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
    attached: apply<Events["attached"], State>(({ event }) => ({
      scope: event.payload.scope,
      kind: event.payload.kind,
      ...(event.payload.parent === undefined ? {} : { parent: event.payload.parent }),
      attributes: event.payload.attributes ?? {},
      opened: false,
      grants: {},
      groups: {},
    })),
  }))((define) => ({
    /** Starts the access of `scope`, an ID of an aggregate of `kind`, below `parent` when it has one. */
    attach: define.handle<Events["attached"], ["attached"]>()(({ command }) => ({
      ok: true,
      events: [{ kind: "attached", payload: command.payload }],
    })),
  }));

  const Present = DomainEntity.on<State>()(({ apply }) => ({
    reparented: apply<Events["reparented"]>(({ state, event }) => ({
      ...state,
      parent: event.payload.parent,
      attributes: { ...state.attributes, ...event.payload.attributes },
    })),
    opened: apply<Events["opened"]>(({ state, event }) => ({
      ...state,
      opened: true,
      grants: { ...state.grants, [event.payload.owner]: owner },
    })),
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
      /** Moves the ID below `parent`, with the attributes that change with the move. */
      reparent: define.handle<Events["reparented"], ["reparented"]>()(({ command }) => ({
        ok: true,
        events: [{ kind: "reparented", payload: command.payload }],
      })),
      /** Starts granting on the ID, with `owner` as its first owner. */
      open: define.handle<Events["opened"], ["opened"]>()<AccessError>(({ state, command }) => {
        if (state.opened) return { ok: false, error: { kind: "alreadyOpened" } };
        return { ok: true, events: [{ kind: "opened", payload: command.payload }] };
      }),
      /** Gives `user` the role `role` on the scope, in place of the one they had. */
      grant: define.handle<Events["granted"], ["granted"]>()<AccessError>(({ state, command }) => {
        if (!state.opened) return notOpened;
        const { user, role } = command.payload;
        if (role !== owner && leavesNoOwner(state, user)) return { ok: false, error: { kind: "lastOwner", user } };
        return { ok: true, events: [{ kind: "granted", payload: command.payload }] };
      }),
      revoke: define.handle<Events["revoked"], ["revoked"]>()<AccessError>(({ state, command }) => {
        if (!state.opened) return notOpened;
        const { user } = command.payload;
        if (!(user in state.grants)) return { ok: false, error: { kind: "notGranted", user } };
        if (leavesNoOwner(state, user)) return { ok: false, error: { kind: "lastOwner", user } };
        return { ok: true, events: [{ kind: "revoked", payload: command.payload }] };
      }),
      /** Gives every member of `group` the role `role` on the scope, in place of the one the group had. */
      grantGroup: define.handle<Events["groupGranted"], ["groupGranted"]>()<AccessError>(({ state, command }) => {
        if (!state.opened) return notOpened;
        const { group, role } = command.payload;
        if (!groups.includes(group)) return { ok: false, error: { kind: "unknownGroup", group } };
        if (role === owner) return { ok: false, error: { kind: "groupOwner", group } };
        return { ok: true, events: [{ kind: "groupGranted", payload: command.payload }] };
      }),
      revokeGroup: define.handle<Events["groupRevoked"], ["groupRevoked"]>()<AccessError>(({ state, command }) => {
        if (!state.opened) return notOpened;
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
