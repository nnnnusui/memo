import { createMemo, type Accessor } from "solid-js";

import type { TextChunkId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import type { Target } from "@/shared/core/es/runtime/Command";
import { Referents, type MarkStatus, type TextMark, type Views } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";
import type { VisibleChar } from "@/web/text/VisibleText";

import { useAggregates, useWatch } from "./subscription";

const pendingMark: MarkStatus = { kind: "pending" };

/** The status of the pending or rejected creation of `link`. */
const markStatusOf = (session: ClientSession, link: LinkState): MarkStatus | undefined => {
  const origin = session.read({ kind: "link", id: link.id })?.origin;
  if (origin?.kind === "pending") return pendingMark;
  if (origin?.kind !== "rejected") return undefined;
  const rejection = session.rejectionOf(origin.command);
  return rejection ? { kind: "rejected", rejection } : undefined;
};

/** A rejected creation shows, while a rejected removal leaves the annotation as the server has it. */
const linkViews = (session: ClientSession): Views => ({
  view: (target) => session.view(target) ?? session.read(target)?.value,
  pieceText: session.pieceText,
});

/** The annotations of `chunk`, and the marks of those with any of their text left in `chars`. */
export const useTextMarks = (
  session: ClientSession, chunk: () => TextChunkId, chars: () => readonly VisibleChar[],
): { links: Accessor<readonly LinkState[]>; marks: Accessor<readonly TextMark[]> } => {
  // The answer has the client's own links too, pending or rejected, read through every layer.
  const linkIds = useWatch(() => ({ kind: "linksOfChunk", chunk: chunk() }));
  useAggregates(() => (linkIds() ?? []).map((id): Target => ({ kind: "link", id })));
  const links = createMemo(() => Referents.linksOf(linkViews(session), linkIds() ?? []));
  const marks = createMemo(() => {
    return Referents.marks(links(), Referents.placementOf(session, chunk()), chars(), (link) => markStatusOf(session, link));
  });
  // The referents of the marks are read as the marks show, so that a tooltip opens with its label.
  useAggregates(() => marks().map((mark) => (mark.referent ? { kind: "referent", id: mark.referent } : undefined)));
  return { links, marks };
};
