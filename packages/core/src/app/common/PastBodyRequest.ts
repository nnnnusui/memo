import type { DocumentId } from "@/core/domain/id";

/** `at` is in milliseconds since the epoch. */
export type PastBodyRequest = { document: DocumentId; at: number };
