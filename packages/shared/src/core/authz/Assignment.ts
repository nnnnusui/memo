import type { Id } from "@/shared/type/struct/Id";

import { DomainEntity } from "../es/DomainEntity";
import type { AccessId } from "./Access";

/**
 * What decides one ID, whatever its aggregate: the access it names, the ID it follows, none for a root such as a
 * workspace, its workspace, and the attributes `A` a project's rules read, so a decision on the ID reads its assignment
 * and that one access, and nothing above it. Its stream is named by the ID.
 */
export type AssignmentState<A extends object> = {
  access: AccessId;
  follows?: Id;
  workspace: Id;
  attributes: A;
};

/** Why an assignment refuses a command. `notNamed`: it does not name `access`, the one the command replaces. */
export type AssignmentError
  = | { kind: "notNamed"; access: AccessId }
    | { kind: "alreadyNamed"; access: AccessId };

/** The payloads of the events of an assignment stream. */
export type AssignmentEvents<A extends object> = {
  assigned: AssignmentState<A>;
  /** `from` is the access replaced, so the followers that still name it are found without the state before. */
  reassigned: { access: AccessId; from: AccessId };
  followed: { follows: Id; attributes?: Partial<A> };
};

/**
 * The assignment aggregate for attributes `A`: which access decides an ID.
 *
 * - It is `create`d with its ID, as a copy of the assignment of the ID it follows, and names the same access from then
 *   on, until it is `assign`ed another.
 * - The IDs that follow it are reassigned by the application; `follow` changes only which ID it follows, never the
 *   access that decides it, as naming another access is for the owners of both.
 * @example
 * ```ts
 * const Assignment = createAssignment<{ writes: "editor" | "annotator" }>();
 * ```
 */
export const createAssignment = <A extends object>() => {
  type State = AssignmentState<A>;
  type Events = AssignmentEvents<A>;

  const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
    assigned: apply<Events["assigned"], State>(({ event }) => event.payload),
  }))((define) => ({
    create: define.handle<Events["assigned"], ["assigned"]>()(({ command }) => ({
      ok: true,
      events: [{ kind: "assigned", payload: command.payload }],
    })),
  }));

  const Present = DomainEntity.on<State>()(({ apply }) => ({
    reassigned: apply<Events["reassigned"]>(({ state, event }) => ({ ...state, access: event.payload.access })),
    followed: apply<Events["followed"]>(({ state, event }) => ({
      ...state,
      follows: event.payload.follows,
      attributes: { ...state.attributes, ...event.payload.attributes },
    })),
  }))((define) => ({
    /**
     * Names `access` in place of the one named now. With `from`, only while that is the one named, so a change that
     * reaches a follower late does not undo what it was given meanwhile.
     */
    assign: define.handle<{ access: AccessId; from?: AccessId }, ["reassigned"]>()<AssignmentError>(({ state, command }) => {
      const { access, from } = command.payload;
      if (from !== undefined && from !== state.access) return { ok: false, error: { kind: "notNamed", access: from } };
      if (access === state.access) return { ok: false, error: { kind: "alreadyNamed", access } };
      return { ok: true, events: [{ kind: "reassigned", payload: { access, from: state.access } }] };
    }),
    /** Follows another ID, with the attributes that change with it. */
    follow: define.handle<Events["followed"], ["followed"]>()(({ command }) => ({
      ok: true,
      events: [{ kind: "followed", payload: command.payload }],
    })),
  }));

  return DomainEntity.combine({
    parts: { absent: Absent, present: Present },
    getKind: (state) => (state === undefined ? "absent" : "present"),
  });
};
