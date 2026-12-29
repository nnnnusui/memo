import { createMemo, type Accessor } from "solid-js";

import type { TextChunkId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Referents, type MarkStatus, type TextMark } from "@/web/notes/Referents";
import { shownThrough, type ClientSession } from "@/web/sync/ClientSession";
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

/** The annotations of `chunk`, over whichever of `chars` they refer to. */
export const useTextMarks = (
  session: ClientSession, chunk: () => TextChunkId, chars: () => readonly VisibleChar[],
): Accessor<readonly TextMark[]> => {
  const changeCount = createChangeCount((listener) => session.subscribe(listener));
  // The answer has the client's own links too, pending or rejected, read through every layer.
  const linkIds = useWatch(() => ({ kind: "linksOfChunk", chunk: chunk() }));
  useAggregates(() => (linkIds() ?? []).map((id): Target => ({ kind: "link", id })));
  const links = createMemo(() => (changeCount(), Referents.linksOf(shownThrough(session), linkIds() ?? [])));
  const marks = createMemo(() => {
    changeCount();
    return Referents.marks(links(), chars(), (link) => markStatusOf(session, link));
  });
  // The referents of the marks are read as the marks show, so that a tooltip opens with its label.
  useAggregates(() => marks().map((mark) => (mark.referent ? { kind: "referent", id: mark.referent } : undefined)));
  return marks;
};
