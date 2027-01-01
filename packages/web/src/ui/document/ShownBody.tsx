import { Show } from "solid-js";

import { useHistoryScope } from "../history/HistoryScope";
import { PastBar } from "../history/PastBar";
import { BodyComparison } from "./BodyComparison";
import { BodyInHistory, type BodyProps } from "./BodyView";

/** An outermost body as the present, as of an entry of its history, or as both side by side. */
export const ShownBody = (props: BodyProps) => {
  const history = useHistoryScope();
  const compared = () => (history.comparing() ? history.chosen() : undefined);
  return (
    <div class="w-full max-w-3xl data-[comparing]:max-w-none mx-auto flex flex-col gap-3"
      data-comparing={compared() ? "" : undefined}
    >
      <Show when={history.chosen()}>
        {(entry) => <PastBar session={props.session} referent={props.referent} entry={entry()} />}
      </Show>
      <Show when={compared()} fallback={<BodyInHistory {...props} />}>
        <BodyComparison {...props} />
      </Show>
    </div>
  );
};
