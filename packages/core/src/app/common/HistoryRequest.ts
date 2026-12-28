import type { DocumentId } from "@/core/domain/id";
import type { HistoryCursor } from "@/core/domain/readModel/History";

/** For `limit` entries before `before`, the `next` of the page read last, or for the latest ones. */
export type HistoryRequest = { document: DocumentId; before?: HistoryCursor | undefined; limit: number };
