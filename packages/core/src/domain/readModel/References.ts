import type { Target } from "@/shared/core/es/runtime/Command";
import { Id } from "@/shared/type/struct/Id";

import { DerivedId } from "../id";
import type { LinkState } from "../model/Link";
import type { ReferentState } from "../model/Referent";
import type { DiscoveryQuery } from "./DiscoveryIndex";

/**
 * That a stream answers the discovery query `query` about the ID `to`. `piece` is the one a text end starts in, by which
 * the reference goes with text moved elsewhere.
 */
export type Reference = { query: DiscoveryQuery["kind"]; to: string; piece?: string };

const ofLink = (link: LinkState): Reference[] => {
  if (link.deleted) return [];
  const { source, target, relation } = link;
  return [
    source.kind === "text"
      ? { query: "linksOfChunk", to: source.chunk, piece: source.start.piece }
      : { query: "linksFrom", to: source.id },
    ...(target.kind === "text" ? [] : [{ query: "linksTo", to: target.id } as const]),
    ...(relation === undefined ? [] : [{ query: "linksLabeled", to: relation } as const]),
  ];
};

const ofReferent = ({ deleted, parent }: ReferentState): Reference[] =>
  deleted || parent.kind !== "workspace" ? [] : [{ query: "referentsOf", to: parent.id }];

/** Users of a form that names no Durable Object, such as those of the prototype, are left out. */
const ofAccess = (access: string, { grants }: { grants: Readonly<Record<string, unknown>> }): Reference[] =>
  DerivedId.sourceOf(access) === undefined ? [] : Object.keys(grants).filter(Id.is).map((user) => ({ query: "workspacesOf", to: user }));

/**
 * The queries that the stream of `target` answers while its state is `state`, so each ID can keep who refers to it.
 * @example
 *   referencesOf({ kind: "referent", id }, topic); // [{ query: "referentsOf", to: workspace }]
 */
export const referencesOf = (target: Target, state: unknown): Reference[] => {
  if (state === undefined) return [];
  if (target.kind === "link") return ofLink(state as LinkState);
  if (target.kind === "referent") return ofReferent(state as ReferentState);
  if (target.kind === "access") return ofAccess(target.id, state as Parameters<typeof ofAccess>[1]);
  return [];
};
