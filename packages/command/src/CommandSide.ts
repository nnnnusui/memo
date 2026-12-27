import { aggregates } from "@/core/app/common/aggregates";
import { CrossChunkMove } from "@/core/domain/editing/CrossChunkMove";
import { SectionRemoval } from "@/core/domain/model/SectionRemoval";
import { createCommandBus, type CommandBus } from "@/shared/core/app/server/CommandBus";
import { startOutbox } from "@/shared/core/app/server/Outbox";
import { createProcessRunner } from "@/shared/core/app/server/ProcessRunner";
import type { EventSink } from "@/shared/core/es/runtime/EventSink";
import type { EventStore } from "@/shared/core/infra/EventStore";

import { createAccessControl } from "./AccessControl";
import { startNameDerivation } from "./NameDerivation";

export type CommandSide = Pick<CommandBus, "dispatch"> & {
  stop: () => void;
};

/**
 * The side that decides commands and stores their events: the command bus over `store`, checked by access control, and
 * the processes of cross-chunk moves, of removing sections and of derived names, which follow the store. It answers no
 * read; every stored event is sent to `sink`, for whoever does. It starts with an empty store.
 */
export const startCommandSide = (p: { store: EventStore; sink: EventSink }): CommandSide => {
  const { store } = p;
  const access = createAccessControl({ store });
  const bus = createCommandBus({ store, aggregates, authorize: access.authorize, effects: access.effects });
  const running = [
    startOutbox({ store, sink: p.sink }),
    createProcessRunner({ store, bus, process: CrossChunkMove }),
    createProcessRunner({ store, bus, process: SectionRemoval }),
    startNameDerivation({ store, bus }),
  ];
  return {
    dispatch: bus.dispatch,
    stop: () => {
      for (const each of running) each.stop();
    },
  };
};
