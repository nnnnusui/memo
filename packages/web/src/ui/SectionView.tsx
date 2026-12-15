import { createMemo, createSignal, Show } from "solid-js";

import { PieceId, type EntityId, type SectionId } from "@/domain/id";
import { createRevision } from "@/web/fn/createRevision";
import type { SelectedSpan } from "@/web/notes/Annotate";
import { Concepts } from "@/web/notes/Concepts";
import type { Workspace } from "@/web/sync/Workspace";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { AnnotatedText } from "./AnnotatedText";
import { AnnotatePanel } from "./AnnotatePanel";
import { ConceptTip } from "./ConceptTip";
import { SectionEditor } from "./SectionEditor";

/**
 * One section to edit and annotate: the editor, the text with tooltips on its annotated spans, and below them the
 * annotate panel for a selection of either. The main text and the details of a concept are both shown this way.
 */
export function SectionView(props: { workspace: Workspace; section: SectionId; onOpen: (entity: EntityId) => void }) {
  const revision = createRevision((listener) => props.workspace.subscribe(listener));
  const [span, setSpan] = createSignal<SelectedSpan>();

  const chars = createMemo((): VisibleChar[] => (revision(), Concepts.chars(props.workspace, props.section)));
  const marks = createMemo(() => (revision(), Concepts.marks(props.workspace, chars())));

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
      <SectionEditor chars={chars()} onEdit={edit} onAnnotate={select} />
      <AnnotatedText
        chars={chars()}
        marks={marks()}
        tip={(marks) => <ConceptTip workspace={props.workspace} marks={marks} onOpen={props.onOpen} />}
        onAnnotate={select}
      />
      <Show when={span()}>
        {(current) => <AnnotatePanel workspace={props.workspace} span={current()} onDone={() => setSpan(undefined)} />}
      </Show>
    </div>
  );
}
