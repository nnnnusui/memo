import { createMemo, createSignal, Show } from "solid-js";

import { PieceId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createChangeCount } from "@/web/fn/createChangeCount";
import type { SelectedSpan } from "@/web/notes/Annotate";
import { Referents, type MarkStatus } from "@/web/notes/Referents";
import { shownThrough, type ClientSession } from "@/web/sync/ClientSession";
import type { LinkState } from "@/core/domain/model/Link";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { EditStatus } from "@/web/text/EditStatus";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { AnnotatePanel } from "./AnnotatePanel";
import { ReferentTip } from "./ReferentTip";
import { describeRejection } from "./describeRejection";
import { EditableText } from "./editable/EditableText";
import { ReadFailureNote } from "./ReadFailure";
import type { StatusActions } from "./RejectionActions";
import { useAggregate, useAggregates, useWatch } from "./subscription";
import { useEditMode } from "./EditScope";
import { ReadOnly, useReadOnly } from "@/web/fn/context/ReadOnly";

const pendingMark: MarkStatus = { kind: "pending" };

/** The status of the pending or rejected creation of `link`. */
const markStatusOf = (session: ClientSession, link: LinkState): MarkStatus | undefined => {
  const origin = session.read({ kind: "link", id: link.id })?.origin;
  if (origin?.kind === "pending") return pendingMark;
  if (origin?.kind !== "rejected") return undefined;
  const rejection = session.rejectionOf(origin.command);
  return rejection ? { kind: "rejected", rejection } : undefined;
};

/**
 * The panel works while the text is only read, as long as the user may write, since annotating changes the links rather
 * than the text.
 */
export function TextChunkView(props: {
  session: ClientSession;
  chunk: TextChunkId;
  onOpen: (referent: ReferentId) => void;
  /** What the text shows while it is empty, such as 見出し. */
  placeholder?: string | undefined;
  /** Called when Backspace is pressed, not held, in the empty text. A space or a line break counts as a character. */
  onBackspaceEmpty?: () => void;
}) {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const [span, setSpan] = createSignal<SelectedSpan>();
  const mode = useEditMode();
  const readOnly = useReadOnly();
  // The annotate panel is not read-only while the text is, as annotating is offered whenever the user may write.
  const annotateReadOnly = () => (mode ? !mode.writable() : readOnly());

  useAggregate(() => ({ kind: "textChunk", id: props.chunk }));
  // The answer has the client's own links too, pending or rejected, read through every layer.
  const linkIds = useWatch(() => ({ kind: "linksOfChunk", chunk: props.chunk }));
  useAggregates(() => (linkIds() ?? []).map((id): Target => ({ kind: "link", id })));
  const chars = createMemo((): VisibleChar[] => (changeCount(), Referents.chars(props.session, props.chunk)));
  const lineStyles = createMemo(() =>
    (changeCount(), (props.session.view({ kind: "textChunk", id: props.chunk }) as TextChunkState | undefined)?.lineStyles));
  const links = createMemo(() => (changeCount(), Referents.linksOf(shownThrough(props.session), linkIds() ?? [])));
  const marks = createMemo(() => {
    changeCount();
    return Referents.marks(links(), chars(), (link) => markStatusOf(props.session, link));
  });
  const status = createMemo((): EditStatus | undefined => {
    changeCount();
    const target = { kind: "textChunk", id: props.chunk };
    const predicted = props.session.view(target) as TextChunkState | undefined;
    if (!predicted) return undefined;
    return EditStatus.of({
      layers: props.session.layers(target),
      chars: chars(),
      pieceText: props.session.pieceText,
      rejectionOf: (id) => props.session.rejectionOf(id),
    });
  });
  const actions: StatusActions = {
    resend: (id) => props.session.resend(id),
    discard: (id) => props.session.discard(id),
    describe: describeRejection,
  };
  // The referents of the marks are read as the marks show, so that a tooltip opens with its label.
  useAggregates(() => marks().map((mark) => (mark.referent ? { kind: "referent", id: mark.referent } : undefined)));

  const edit = (base: readonly VisibleChar[], next: string) => {
    for (const command of VisibleText.diff(base, next, PieceId.generate)) {
      props.session.submit({ kind: "textChunk", id: props.chunk }, command.kind, command.payload);
    }
  };

  const select = (from: VisibleChar, to: VisibleChar) => {
    const list = chars();
    const text = list.slice(VisibleText.indexOf(list, from.ref), VisibleText.indexOf(list, to.ref) + 1)
      .map((char) => char.text).join("");
    setSpan({ chunk: props.chunk, start: from.ref, end: to.ref, text });
  };

  return (
    <div class="flex flex-col gap-2">
      <EditableText
        chars={chars()}
        marks={marks()}
        status={status()}
        lineStyles={lineStyles()}
        placeholder={props.placeholder}
        actions={actions}
        tip={(marks) => <ReferentTip session={props.session} chunk={props.chunk} marks={marks()} onOpen={props.onOpen} />}
        onEdit={edit}
        onAnnotate={select}
        onBackspaceEmpty={props.onBackspaceEmpty}
      />
      <ReadFailureNote session={props.session} topics={[`textChunk:${props.chunk}`, `linksOfChunk:${props.chunk}`]} />
      <Show when={span()}>
        {(current) => (
          <ReadOnly value={annotateReadOnly}>
            <AnnotatePanel session={props.session} span={current()} onDone={() => setSpan(undefined)} />
          </ReadOnly>
        )}
      </Show>
    </div>
  );
}
