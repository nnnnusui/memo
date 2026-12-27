import { createMemoryEventStore } from "./EventStore";
import { describeEventStore } from "./EventStoreContract";

describeEventStore("memory", (spec) => spec(createMemoryEventStore()));
