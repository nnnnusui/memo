import { createMemo } from "solid-js";

import type { WorkspaceId } from "@/core/domain/id";
import { RelationGraph } from "@/core/domain/readModel/RelationGraph";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";

import { useAggregates, useSubscriptions, useWatch, useWatches } from "../subscription";

/**
 * Reads the relation graph of `workspace` while the calling component lives: its referents, its relations, the links
 * labeled with them or between them, and the streams that tell the subject of each link from text. With `mentions`
 * giving `true`, it also reads every link to a referent of the workspace, for the mentions that state no relation.
 * The graph grows as these arrive.
 */
export const useRelationGraph = (workspace: () => WorkspaceId | undefined, mentions: () => boolean = () => false) => {
  const session = useSubscriptions();
  const revision = createRevision((listener) => session.subscribe(listener));
  const referentIds = useWatch(() => {
    const id = workspace();
    return id ? { kind: "referentsOf", workspace: id } : undefined;
  });
  useAggregates(() => (referentIds() ?? []).map((id): Target => ({ kind: "referent", id })));
  const referents = createMemo(() => (revision(), Referents.referentsOf(session, referentIds() ?? [])));
  const relations = createMemo(() => Relations.relationsOf(referents()));
  const linkIds = useWatches(() => [
    ...Relations.queriesOf(relations().map((relation) => relation.id)),
    ...(mentions() ? Relations.mentionQueriesOf(referents().filter((it) => it.kind !== "relation").map((it) => it.id)) : []),
  ]);
  useAggregates(() => linkIds().map((id): Target => ({ kind: "link", id })));
  const links = createMemo(() => (revision(), Referents.linksOf(session, linkIds())));
  useAggregates(() => (revision(), Relations.subjectChain(session, links())));
  const vocabulary = createMemo(() => RelationGraph.vocabulary(links()));
  const edges = createMemo(() => {
    revision();
    return RelationGraph.edges(Relations.sourcesOf(session, links()), vocabulary());
  });
  const mentionEdges = createMemo(() => {
    revision();
    return mentions() ? RelationGraph.mentions(Relations.sourcesOf(session, links())) : [];
  });
  return { referents, relations, links, vocabulary, edges, mentions: mentionEdges };
};

/** The graph `useRelationGraph` reads. */
export type RelationGraphReader = ReturnType<typeof useRelationGraph>;
