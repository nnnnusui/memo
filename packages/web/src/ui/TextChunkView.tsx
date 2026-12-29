import { createMemo, createSignal, Show } from "solid-js";

import { PieceId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import { createChangeCount } from "@/web/fn/createChangeCount";
import type { SelectedSpan } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { EditStatus } from "@/web/text/EditStatus";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { AnnotatePanel } from "./AnnotatePanel";
import { ReferentTip } from "./ReferentTip";
import { describeRejection } from "./describeRejection";
import { EditableText } from "./editable/EditableText";
import { ReadFailureNote } from "./ReadFailure";
import type { StatusActions } from "./RejectionActions";
import { useAggregate } from "./subscription";
import { useTextMarks } from "./useTextMarks";
import { useEditMode } from "./EditScope";
import { ReadOnly, useReadOnly } from "@/web/fn/context/ReadOnly";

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
  const chars = createMemo((): VisibleChar[] => (changeCount(), Referents.chars(props.session, props.chunk)));
  const lineStyles = createMemo(() =>
    (changeCount(), (props.session.view({ kind: "textChunk", id: props.chunk }) as TextChunkState | undefined)?.lineStyles));
  const marks = useTextMarks(props.session, () => props.chunk, chars);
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
