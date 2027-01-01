import { Show } from "solid-js";

import { useFocusScope, useFocusTree } from "@/web/ui/focus";
import { useKeyGuide } from "@/web/ui/keyGuide";
import { StyleNextKey } from "@/web/ui/style/StyleNextKey";
import { cn } from "@/web/fn/cn";

/**
 * In `BlockToolbars`, whose block has to be `relative`: the place at its end where Ctrl+Enter adds a text, shown while
 * Ctrl is held and the key acts on that block. Right of where the toolbar below the block starts.
 */
export const InsertionHint = () => {
  const tree = useFocusTree();
  const scope = useFocusScope();
  const guide = useKeyGuide();
  const shown = () => {
    if (!guide?.ctrlHeld() || !scope) return false;
    const acts = scope.kind === "container" ? tree.at(scope) : tree.within(scope);
    return acts && guide.atFocus().some(({ trigger }) => trigger === "Ctrl+Enter");
  };
  return (
    <Show when={shown()}>
      <div
        class={cn(
          "pointer-events-none",
          "col-start-2 absolute top-[calc(100%+3px)] left-20 w-12 h-0.5 z-10",
          "bg-added rounded-full",
        )}
        aria-hidden="true"
        data-testid="insertion-hint"
      >
        <StyleNextKey class="left-0 bottom-[calc(100%+5px)]">Ctrl+Enter</StyleNextKey>
      </div>
    </Show>
  );
};
