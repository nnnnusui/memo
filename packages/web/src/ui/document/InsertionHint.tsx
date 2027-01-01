import { Show } from "solid-js";

import { useFocusScope, useFocusTree } from "@/web/ui/focus";
import { useKeyGuide } from "@/web/ui/keyGuide";
import { StyleKeyHint } from "@/web/ui/style/StyleKeyHint";
import { cn } from "@/web/fn/cn";

import { useRailAround } from "./Rails";

/** Along the lower edge of its box, which spans the text, and from the rail around where there is one, as `└──`. */
const InsertionLine = () => {
  const rail = useRailAround();
  return (
    <div
      class={cn(
        "absolute right-0 bottom-0 h-0.5 data-[branch]:h-4",
        "border-b-2 data-[branch]:border-l-2 border-added data-[branch]:rounded-bl-md",
      )}
      style={{ left: `-${rail() ?? "0px"}` }}
      data-branch={rail() && ""}
      data-testid="insertion-line"
    />
  );
};

/**
 * In `BlockToolbars`, outside the rail of its block, which has to be `relative`: the place at its end where Ctrl+Enter
 * adds a text, shown from the moment that Ctrl goes down, while the key acts on that block. Its key hint is right of the
 * toolbar below the block.
 */
export const InsertionHint = () => {
  const tree = useFocusTree();
  const scope = useFocusScope();
  const guide = useKeyGuide();
  const shown = () => {
    if (!scope || !(guide?.ctrlDown() || guide?.ctrlHeld())) return false;
    const acts = scope.kind === "container" ? tree.at(scope) : tree.within(scope);
    return acts && guide.atFocus().some(({ trigger }) => trigger === "Ctrl+Enter");
  };
  return (
    <Show when={shown()}>
      <div class="pointer-events-none col-start-2 absolute inset-x-0 top-[calc(100%+6px)] h-0.5 z-10"
        aria-hidden="true"
        data-testid="insertion-hint"
      >
        <InsertionLine />
        <Show when={guide?.ctrlHeld()}>
          <StyleKeyHint class="left-20 bottom-[calc(100%+5px)]">Ctrl+Enter</StyleKeyHint>
        </Show>
      </div>
    </Show>
  );
};
