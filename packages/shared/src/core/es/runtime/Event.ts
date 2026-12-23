import type { DomainEvent } from "@/shared/core/es/DomainEvent";

/** An event of any aggregate. */
export type AnyEvent = DomainEvent<string, unknown>;

/** An event as stored: with its stream and its revision there, counted from 1. */
export type StoredEvent = AnyEvent & { stream: string; revision: number };
