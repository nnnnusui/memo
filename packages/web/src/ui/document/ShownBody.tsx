import { Show } from "solid-js";

import { useHistoryScope } from "../history/HistoryScope";
import { PastBar } from "../history/PastBar";
import { PlannedBody } from "../undo/PlannedBody";
import { useUndo } from "../undo/UndoContext";
import { BodyComparison } from "./BodyComparison";
import { BodyInHistory, type BodyProps } from "./BodyView";

/** An outermost body: as an open undo plan would have it, as of an entry of its history beside the present or not, or as the present. */
export const ShownBody = (props: BodyProps) => {
  const history = useHistoryScope();
  const undo = useUndo();
  const plan = () => undo?.open.plan();
  const compared = () => (history.comparing() ? history.chosen() : undefined);
  return (
    <>
      <Show when={plan()}>
        {(planned) => (
          <PlannedBody session={props.session}
            referent={props.referent}
            depth={props.depth}
            direction={undo?.open.now()?.direction ?? "back"}
            plan={planned()}
            ends={undo?.open.ends() ?? { last: undefined, further: undefined }}
            allowed={undo?.allowed() === true}
            onApply={() => undo?.confirm()}
            onDrop={() => undo?.drop()}
          />
        )}
      </Show>
      {/* Hidden behind a plan rather than removed, as the caret goes back to it. */}
      <div class="w-full max-w-3xl data-[comparing]:max-w-none mx-auto flex data-[behind]:hidden flex-col gap-3"
        data-comparing={compared() ? "" : undefined}
        data-behind={plan() ? "" : undefined}
      >
        <Show when={history.chosen()}>
          {(entry) => <PastBar session={props.session} referent={props.referent} entry={entry()} />}
        </Show>
        <Show when={compared()} fallback={<BodyInHistory {...props} />}>
          <BodyComparison {...props} />
        </Show>
      </div>
    </>
  );
};
