import { createMemo } from "solid-js";

import type { WorkspaceId } from "@/core/domain/id";
import { RelationGraph } from "@/core/domain/readModel/RelationGraph";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Referents } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";

import { useAggregates, useSubscriptions, useWatch, useWatches } from "../subscription";

/**
 * With `mentions` giving `true`, also reads every link to a referent of the workspace, for the mentions, which state no
 * relation. The graph grows as the streams arrive.
 */
export const useRelationGraph = (workspace: () => WorkspaceId | undefined, mentions: () => boolean = () => false) => {
  const session = useSubscriptions();
  const changeCount = createChangeCount((listener) => session.subscribe(listener));
  const referentIds = useWatch(() => {
    const id = workspace();
    return id ? { kind: "referentsOf", workspace: id } : undefined;
  });
  useAggregates(() => (referentIds() ?? []).map((id): Target => ({ kind: "referent", id })));
  const referents = createMemo(() => (changeCount(), Referents.referentsOf(session, referentIds() ?? [])));
  const relations = createMemo(() => Relations.relationsOf(referents()));
  const linkIds = useWatches(() => [
    ...Relations.queriesOf(relations().map((relation) => relation.id)),
    ...(mentions() ? Relations.mentionQueriesOf(referents().map((it) => it.id)) : []),
  ]);
  useAggregates(() => linkIds().map((id): Target => ({ kind: "link", id })));
  const links = createMemo(() => (changeCount(), Referents.linksOf(session, linkIds())));
  useAggregates(() => (changeCount(), Relations.subjectChain(session, links())));
  const vocabulary = createMemo(() => RelationGraph.vocabulary(links()));
  const edges = createMemo(() => {
    changeCount();
    return RelationGraph.edges(Relations.sourcesOf(session, links()), vocabulary());
  });
  const mentionEdges = createMemo(() => {
    changeCount();
    return mentions() ? RelationGraph.mentions(Relations.sourcesOf(session, links())) : [];
  });
  return { referents, relations, links, vocabulary, edges, mentions: mentionEdges };
};

export type RelationGraphReader = ReturnType<typeof useRelationGraph>;
