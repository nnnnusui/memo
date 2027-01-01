import { Portal } from "@solidjs/web";
import { createMemo, Show } from "solid-js";

import { useWayBack } from "./focus";
import { useKeyGuide } from "./keyGuide";
import { StyleKeyHint } from "./style/StyleKeyHint";

/** At the caret, shown while Ctrl is held and Ctrl+. leads back to it from the last popover. */
export const ReturnKeyHint = () => {
  const guide = useKeyGuide();
  const wayBack = useWayBack();
  const place = createMemo(() => (guide?.ctrlHeld() ? wayBack() : undefined));
  return (
    <Show when={place()}>
      {(at) => (
        <Portal>
          <div class="pointer-events-none fixed z-[1001]"
            style={{ left: `${at().x}px`, top: `${at().y}px` }}
            aria-hidden="true"
            data-testid="return-key-hint"
          >
            <StyleKeyHint class="-left-3.5 bottom-1">Ctrl+.</StyleKeyHint>
          </div>
        </Portal>
      )}
    </Show>
  );
};
