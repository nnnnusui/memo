import type { Connection, ServerMessage } from "@/core/app/common/Connection";
import type { HistoryRequest } from "@/core/app/common/HistoryRequest";
import type { AccessState } from "@/core/authz/Access";
import type { AssignmentState } from "@/core/authz/Assignment";
import { canRead, type PolicyContext } from "@/core/authz/Policy";
import { History, type HistoryPage } from "@/core/domain/readModel/History";
import type { Actor } from "@/shared/core/es/Actor";
import { streamOf, targetOf } from "@/shared/core/es/runtime/Command";
import type { EventSink } from "@/shared/core/es/runtime/EventSink";

import { createStreamCopies } from "./StreamCopies";
import { createSubscriptionHub } from "./Subscriptions";

export type QuerySide = EventSink & {
  /** `actor` is trusted, not authenticated. */
  connect: (actor: Actor, deliver: (message: ServerMessage) => void) => Connection;
  /** `actor` is trusted, not authenticated. `undefined` when they may not read the document. */
  history: (request: HistoryRequest, actor: Actor) => Promise<HistoryPage | undefined>;
};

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
    history: async (request, actor) => {
      const readable = (stream: string) => canRead(load, actor, targetOf(stream));
      if (!(await readable(streamOf({ kind: "document", id: request.document })))) return undefined;
      return History.page({
        ...request,
        read: async (stream, before) => ((await readable(stream)) ? copies.readBefore(stream, before) : []),
      });
    },
  };
};
