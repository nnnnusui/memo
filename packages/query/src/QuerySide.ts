import type { Connection, ServerMessage } from "@/core/app/common/Connection";
import type { AccessState } from "@/core/authz/Access";
import type { AssignmentState } from "@/core/authz/Assignment";
import { canRead, type PolicyContext } from "@/core/authz/Policy";
import type { Actor } from "@/shared/core/es/Actor";
import type { EventSink } from "@/shared/core/es/runtime/EventSink";

import { createStreamCopies } from "./StreamCopies";
import { createSubscriptionHub } from "./Subscriptions";

export type QuerySide = EventSink & {
  /** Opens a connection of `actor`, which is taken as given, not authenticated. */
  connect: (actor: Actor, deliver: (message: ServerMessage) => void) => Connection;
};

/**
 * The side that answers reads, from copies it builds of the events it receives and from nothing else. Who may read is
 * decided by the assignments and accesses as copied, so a grant or a revocation takes effect once it is received.
 * @example
 *   const query = createQuerySide();
 *   const command = startCommandSide({ store, sink: query });
 */
export const createQuerySide = (): QuerySide => {
  const copies = createStreamCopies();
  const load: PolicyContext["load"] = {
    assignment: async (id) => copies.state({ kind: "assignment", id }) as AssignmentState | undefined,
    access: async (id) => copies.state({ kind: "access", id }) as AccessState | undefined,
  };
  const hub = createSubscriptionHub({ copies, canRead: (actor, target) => canRead(load, actor, target) });
  return {
    receive: async (events) => {
      const added = copies.add(events);
      if (added.length > 0) hub.refresh(added);
    },
    connect: hub.connect,
  };
};
