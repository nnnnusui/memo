import type { DomainEvent } from "@/shared/core/es/DomainEvent";

export type AnyEvent = DomainEvent<string, unknown>;

export type StoredEvent = AnyEvent & { stream: string; revision: number };
