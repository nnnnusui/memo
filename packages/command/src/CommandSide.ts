import { aggregates } from "@/core/app/common/aggregates";
import { CrossChunkMove } from "@/core/domain/editing/CrossChunkMove";
import { EmbeddedSection } from "@/core/domain/model/EmbeddedSection";
import { MovedBlock } from "@/core/domain/model/MovedBlock";
import { createCommandBus, createLoader, type CommandBus } from "@/shared/core/app/server/CommandBus";
import { startOutbox } from "@/shared/core/app/server/Outbox";
import { createProcessRunner } from "@/shared/core/app/server/ProcessRunner";
import type { EventSink } from "@/shared/core/es/runtime/EventSink";
import type { EventFeed, EventStore } from "@/shared/core/infra/EventStore";

import { createAccessControl } from "./AccessControl";
import { createAssignmentIndex } from "./AssignmentIndex";
import { startNameDerivation } from "./NameDerivation";

export type CommandSide = Pick<CommandBus, "dispatch"> & {
  stop: () => void;
};

/** `store` has to be empty, as what this keeps in memory is built only from the events stored from then on. */
export const startCommandSide = (p: { store: EventStore & EventFeed; sink: EventSink }): CommandSide => {
  const { store } = p;
  const load = createLoader({ store, aggregates });
  const index = createAssignmentIndex();
  const unsubscribe = store.subscribe((events) => {
    for (const event of events) index.apply(event);
  });
  const access = createAccessControl({ load, followersOf: index.followersOf });
  const bus = createCommandBus({ store, aggregates, load, authorize: access.authorize, effects: access.effects });
  const running = [
    { stop: unsubscribe },
    startOutbox({ feed: store, sink: p.sink }),
    createProcessRunner({ feed: store, bus, process: CrossChunkMove }),
    createProcessRunner({ feed: store, bus, process: EmbeddedSection }),
    createProcessRunner({ feed: store, bus, process: MovedBlock }),
    startNameDerivation({ feed: store, bus }),
  ];
  return {
    dispatch: bus.dispatch,
    stop: () => {
      for (const each of running) each.stop();
    },
  };
};
