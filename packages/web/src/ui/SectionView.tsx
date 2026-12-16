import { createMemo, createSignal, Show } from "solid-js";

import { PieceId, type ReferentId, type SectionId } from "@/core/domain/id";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createRevision } from "@/web/fn/createRevision";
import type { SelectedSpan } from "@/web/notes/Annotate";
import { AnnotationStatus, type MarkStatus } from "@/web/notes/AnnotationStatus";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";
import type { SectionState } from "@/core/domain/section/Section";
import { EditStatus } from "@/web/text/EditStatus";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { AnnotatePanel } from "./AnnotatePanel";
import { ReferentTip } from "./ReferentTip";
import { describeRejection } from "./describeRejection";
import { EditableText } from "./editable/EditableText";
import type { StatusActions } from "./RejectionActions";
import { useAggregate, useAggregates, useWatch } from "./subscription";

/**
 * One section to edit and annotate: its text, edited in place with tooltips on its annotated spans, and below it the
 * annotate panel for a selection. The client's own pending and rejected edits are shown in the text. The main text and the details of a referent are both shown this way. It reads the
 * section, the links on it, and the referents of its marks, while it is shown.
 */
export function SectionView(props: { session: ClientSession; section: SectionId; onOpen: (referent: ReferentId) => void }) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const [span, setSpan] = createSignal<SelectedSpan>();

  useAggregate(() => ({ kind: "section", id: props.section }));
  const listed = useWatch(() => ({ kind: "linksOfSection", section: props.section }));
  // The client's own links that the server has not accepted: pending ones show before the server lists them.
  const annotations = createMemo(() => {
    revision();
    return AnnotationStatus.ofSection(props.section, props.session.pendingCommands(), props.session.rejections());
  });
  const linkIds = createMemo(() => [...new Set([...(listed() ?? []), ...annotations().pending])]);
  useAggregates(() => linkIds().map((id): Target => ({ kind: "link", id })));
  const chars = createMemo((): VisibleChar[] => (revision(), Referents.chars(props.session, props.section)));
  const links = createMemo(() => (revision(), Referents.linksOf(props.session, linkIds())));
  const marks = createMemo(() => {
    const { pending, rejected } = annotations();
    const pendingStatus: MarkStatus = { kind: "pending" };
    const accepted = Referents.marks(links(), chars(), (link) => (pending.has(link.id) ? pendingStatus : undefined));
    const refused = rejected.flatMap(({ link, rejection }) =>
      Referents.marks([link], chars(), () => ({ kind: "rejected", rejection })));
    return [...accepted, ...refused];
  });
  const status = createMemo((): EditStatus | undefined => {
    revision();
    const target = { kind: "section", id: props.section };
    const predicted = props.session.view(target) as SectionState | undefined;
    if (!predicted) return undefined;
    const confirmed = props.session.confirmed(target) as SectionState | undefined;
    const rejected = props.session.rejections()
      .filter((rejection) => rejection.target.kind === "section" && rejection.target.id === props.section);
    return EditStatus.of({
      predicted: predicted.placement,
      confirmed: confirmed?.placement,
      chars: chars(),
      pieceText: props.session.pieceText,
      rejected,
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
      props.session.submit({ kind: "section", id: props.section }, command.kind, command.payload);
    }
  };

  const select = (from: VisibleChar, to: VisibleChar) => {
    const list = chars();
    const text = list.slice(VisibleText.indexOf(list, from.ref), VisibleText.indexOf(list, to.ref) + 1)
      .map((char) => char.text).join("");
    setSpan({ section: props.section, start: from.ref, end: to.ref, text });
  };

  return (
    <div class="flex flex-col gap-2">
      <EditableText
        chars={chars()}
        marks={marks()}
        status={status()}
        actions={actions}
        tip={(marks) => <ReferentTip session={props.session} marks={marks} onOpen={props.onOpen} />}
        onEdit={edit}
        onAnnotate={select}
      />
      <Show when={span()}>
        {(current) => <AnnotatePanel session={props.session} span={current()} onDone={() => setSpan(undefined)} />}
      </Show>
    </div>
  );
}
