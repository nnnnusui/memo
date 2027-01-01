import { Show } from "solid-js";

import { useFocusScope, useFocusTree } from "@/web/ui/focus";
import { useKeyGuide } from "@/web/ui/keyGuide";
import { StyleKeyHint } from "@/web/ui/style/StyleKeyHint";

/** In `BlockToolbars`, over the start of its empty text: the arrow keys that take it in or out of a section now. */
export const NestingKeyHints = () => {
  const tree = useFocusTree();
  const scope = useFocusScope();
  const guide = useKeyGuide();
  const acts = (key: "←" | "→") =>
    guide?.ctrlHeld() && scope && tree.within(scope) && guide.atFocus().some(({ trigger }) => trigger === key);
  return (
    <div class="pointer-events-none col-start-2 absolute inset-x-0 top-0 h-12 z-10"
      aria-hidden="true"
    >
      <Show when={acts("←")}>
        <StyleKeyHint class="top-3.5 -left-5 bottom-auto after:hidden"
          data-testid="nesting-key-hint"
        >←</StyleKeyHint>
      </Show>
      <Show when={acts("→")}>
        <StyleKeyHint class="top-3.5 left-5 bottom-auto after:hidden"
          data-testid="nesting-key-hint"
        >→</StyleKeyHint>
      </Show>
    </div>
  );
};
