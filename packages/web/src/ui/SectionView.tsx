import { createMemo, createSignal, Show } from "solid-js";

import { PieceId, type ReferentId, type SectionId } from "@/domain/id";
import { createRevision } from "@/web/fn/createRevision";
import type { SelectedSpan } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import type { Workspace } from "@/web/sync/Workspace";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { AnnotatePanel } from "./AnnotatePanel";
import { ReferentTip } from "./ReferentTip";
import { EditableText } from "./editable/EditableText";

/**
 * One section to edit and annotate: its text, edited in place with tooltips on its annotated spans, and below it the
 * annotate panel for a selection. The main text and the details of a referent are both shown this way.
 */
export function SectionView(props: { workspace: Workspace; section: SectionId; onOpen: (referent: ReferentId) => void }) {
  const revision = createRevision((listener) => props.workspace.subscribe(listener));
  const [span, setSpan] = createSignal<SelectedSpan>();

  const chars = createMemo((): VisibleChar[] => (revision(), Referents.chars(props.workspace, props.section)));
  const marks = createMemo(() => (revision(), Referents.marks(props.workspace, chars())));

  const edit = (base: readonly VisibleChar[], next: string) => {
    for (const command of VisibleText.diff(base, next, PieceId.generate)) {
      props.workspace.submit({ kind: "section", id: props.section }, command.kind, command.payload);
    }
  };

  const select = (from: VisibleChar, to: VisibleChar) => {
    const list = chars();
    const text = list.slice(VisibleText.indexOf(list, from.ref), VisibleText.indexOf(list, to.ref) + 1)
      .map((char) => char.text).join("");
    setSpan({ start: from.ref, end: to.ref, text });
  };

  return (
    <div class="flex flex-col gap-2">
      <EditableText
        chars={chars()}
        marks={marks()}
        tip={(marks) => <ReferentTip workspace={props.workspace} marks={marks} onOpen={props.onOpen} />}
        onEdit={edit}
        onAnnotate={select}
      />
      <Show when={span()}>
        {(current) => <AnnotatePanel workspace={props.workspace} span={current()} onDone={() => setSpan(undefined)} />}
      </Show>
    </div>
  );
}
