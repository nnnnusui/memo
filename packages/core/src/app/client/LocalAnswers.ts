import type { LinkState } from "@/core/domain/model/Link";
import { subjectOf, type DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { ReferentState } from "@/core/domain/model/Referent";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { Target } from "@/shared/core/es/runtime/Command";

export type Held = { target: Target; state: unknown };

const placesPiece = (chunk: TextChunkState | undefined, piece: string): boolean =>
  chunk?.placement.some((entry) => entry.span.piece === piece) ?? false;

/**
 * As the server's discovery index would answer once the client's own commands are stored. `stateOf` reads another held
 * stream, such as the text chunk that a link's text end is in.
 */
const answers = (query: DiscoveryQuery, held: Held, stateOf: (target: Target) => unknown): boolean => {
  const { target, state } = held;
  if (state === undefined) return false;
  switch (query.kind) {
    case "linksOfChunk": {
      if (target.kind !== "link") return false;
      const link = state as LinkState;
      if (link.deleted || link.source.kind !== "text") return false;
      const chunk = stateOf({ kind: "textChunk", id: query.chunk }) as TextChunkState | undefined;
      return placesPiece(chunk, link.source.start.piece);
    }
    case "linksFrom":
    case "linksTo": {
      if (target.kind !== "link") return false;
      const link = state as LinkState;
      const end = query.kind === "linksFrom" ? link.source : link.target;
      return !link.deleted && end.kind !== "text" && end.id === query.id;
    }
    case "linksLabeled": {
      if (target.kind !== "link") return false;
      const link = state as LinkState;
      return !link.deleted && link.relation === query.relation;
    }
    case "referentsOf": {
      if (target.kind !== "referent") return false;
      const referent = state as ReferentState;
      return !referent.deleted && referent.parent.kind === "workspace" && referent.parent.id === query.workspace;
    }
    // The access of a workspace is created by the system, so a client has none of its own.
    case "workspacesOf":
      return false;
  }
};

/**
 * `own` are the streams the client holds. Without the server's answer the result is `undefined`, unless `query` asks
 * about a stream that the server has confirmed nothing of: nothing the server stores names it, so the client's own
 * streams are the whole answer.
 */
const of = (
  query: DiscoveryQuery,
  server: readonly string[] | undefined,
  own: readonly Held[],
  stateOf: (target: Target) => unknown,
): string[] | undefined => {
  const subject = subjectOf(query);
  const answer = server ?? (own.some((held) => held.target.id === subject) ? [] : undefined);
  if (answer === undefined) return undefined;
  const known = new Set(answer);
  const added = own.filter((held) => !known.has(held.target.id) && answers(query, held, stateOf)).map((held) => held.target.id);
  return [...answer, ...added];
};

export const LocalAnswers = { of, answers };
