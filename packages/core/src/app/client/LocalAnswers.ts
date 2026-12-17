import type { LinkState } from "@/core/domain/link/Link";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { ReferentState } from "@/core/domain/referent/Referent";
import type { SectionState } from "@/core/domain/section/Section";
import type { Target } from "@/shared/core/es/runtime/Command";

/** A stream the client holds, by its target, with its state read through every layer. */
export type Held = { target: Target; state: unknown };

const placesPiece = (section: SectionState | undefined, piece: string): boolean =>
  section?.placement.some((entry) => entry.span.piece === piece) ?? false;

/**
 * Whether `held` answers `query`, by its state as the client reads it, as the server's discovery index would answer
 * once the client's own commands are stored. `stateOf` reads another held stream, such as the section a link's text
 * end is in.
 */
const answers = (query: DiscoveryQuery, held: Held, stateOf: (target: Target) => unknown): boolean => {
  const { target, state } = held;
  if (state === undefined) return false;
  switch (query.kind) {
    case "linksOfSection": {
      if (target.kind !== "link") return false;
      const link = state as LinkState;
      if (link.deleted || link.source.kind !== "text") return false;
      const section = stateOf({ kind: "section", id: query.section }) as SectionState | undefined;
      return placesPiece(section, link.source.start.piece);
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
    case "sectionsOfPiece":
      return target.kind === "section" && placesPiece(state as SectionState, query.piece);
  }
};

/** The ID of the stream `query` asks about, when it asks about one. */
const subjectOf = (query: DiscoveryQuery): string | undefined => {
  switch (query.kind) {
    case "linksOfSection":
      return query.section;
    case "linksFrom":
    case "linksTo":
      return query.id;
    case "linksLabeled":
      return query.relation;
    case "referentsOf":
      return query.workspace;
    case "sectionsOfPiece":
      return undefined;
  }
};

/**
 * The IDs the client's own commands add to the server's answer of `query`: those of the held streams that the server
 * has confirmed nothing of, such as a link whose creation is pending or rejected, and that answer it. They follow the
 * server's answer, in the order the streams are given.
 *
 * Without the server's answer yet, it is `undefined`, unless `query` asks about one of those streams: the server
 * stores nothing that names a stream it has not stored, so the client's own streams are the whole answer, such as
 * the links from a comment whose creation is rejected.
 * @example
 *   LocalAnswers.of({ kind: "linksOfSection", section }, serverAnswer, ownStreams, (target) => session.read(target)?.value);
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

/** Answers of discovery queries with what the client's own commands add. */
export const LocalAnswers = { of, answers };
