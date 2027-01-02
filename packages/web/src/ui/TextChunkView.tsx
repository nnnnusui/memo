import { createMemo, createSignal, Show } from "solid-js";

import { PieceId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import { Annotate, type SelectedSpan } from "@/web/notes/Annotate";
import { AnnotationDiff } from "@/web/notes/AnnotationDiff";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import { EditStatus } from "@/web/text/EditStatus";
import { TextDiff } from "@/web/text/TextDiff";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { AnnotatePanel } from "./AnnotatePanel";
import { ReferentTip } from "./ReferentTip";
import { describeRejection } from "./describeRejection";
import { EditableText } from "./editable/EditableText";
import type { ShownStatus } from "./editable/TextRuns";
import { OperationNote, useOperation } from "./operation";
import { ReadFailureNote } from "./ReadFailure";
import type { StatusActions } from "./RejectionActions";
import { useAggregate } from "./subscription";
import { useFlows } from "./undo/UndoContext";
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
  /** Whether its lines are to be level with those of another column. */
  leveled?: boolean;
  /** The body that a comparison is with, for marking what came since. */
  since?: PastBody | undefined;
}) {
  const [span, setSpan] = createSignal<SelectedSpan>();
  const mode = useEditMode();
  const readOnly = useReadOnly();
  // The annotate panel is not read-only while the text is, as annotating is offered whenever the user may write.
  const annotateReadOnly = () => (mode ? !mode.writable() : readOnly());

  useAggregate(() => ({ kind: "textChunk", id: props.chunk }));
  const chars = createMemo((): VisibleChar[] => Referents.chars(props.session, props.chunk));
  const lineStyles = createMemo(() =>
    (props.session.view({ kind: "textChunk", id: props.chunk }) as TextChunkState | undefined)?.lineStyles);
  const { links, marks } = useTextMarks(props.session, () => props.chunk, chars);
  const status = createMemo((): EditStatus | undefined => {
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
  const added = createMemo(() => {
    const state = props.session.view({ kind: "textChunk", id: props.chunk }) as TextChunkState | undefined;
    if (!props.since || !state) return undefined;
    return TextDiff.of({
      before: props.since.chunks[props.chunk]?.placement,
      after: state.placement,
      pieceText: props.session.pieceText,
    }).chars;
  });
  /** That of an edit under way comes before what came since. */
  const shownStatus = createMemo((): ShownStatus | undefined => {
    const [own, since] = [status(), added()];
    return own && since ? { chars: since.map((char, index) => own.chars[index] ?? char), statusOnly: own.statusOnly } : own;
  });
  const shownMarks = createMemo(() => {
    const { since } = props;
    if (!since) return marks();
    const links = new Map(since.links.map((link) => [link.id, link]));
    return AnnotationDiff.against(marks(), ({ id }) => links.get(id) ?? null, "added");
  });
  // Removing an annotation, which shows below the text, as its tooltip goes with it.
  const removal = useOperation(props.session);
  const actions: StatusActions = {
    resend: (id) => props.session.resend(id),
    discard: (id) => props.session.discard(id),
    describe: describeRejection,
  };

  const flows = useFlows(props.session);
  const edit = (base: readonly VisibleChar[], next: string, caret: number | undefined) => {
    const ends = links().flatMap(({ source }) => (source.kind === "text" ? [source.end] : []));
    const placement = Referents.placementOf(props.session, props.chunk);
    const commands = VisibleText.diff(base, next, PieceId.generate, { caret, spans: { placement, ends } });
    if (commands.length > 0) flows.submitFlow(commands.map((command) => ({ target: { kind: "textChunk", id: props.chunk }, ...command })));
    return VisibleText.edited(base, next, commands, { caret });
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
        marks={shownMarks()}
        status={shownStatus()}
        levelOf={props.leveled ? (line) => line : undefined}
        lineStyles={lineStyles()}
        placeholder={props.placeholder}
        actions={actions}
        tip={(marks) => (
          <ReferentTip session={props.session}
            chunk={props.chunk}
            marks={marks()}
            onOpen={props.onOpen}
            onRemove={annotateReadOnly() ? undefined : (link) => removal.send([Annotate.unannotate(link)])}
          />
        )}
        onEdit={edit}
        onAnnotate={select}
        onBackspaceEmpty={props.onBackspaceEmpty}
      />
      <ReadFailureNote session={props.session} topics={[`textChunk:${props.chunk}`, `linksOfChunk:${props.chunk}`]} />
      <ReadOnly value={annotateReadOnly}>
        <OperationNote session={props.session} operation={removal} />
      </ReadOnly>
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
