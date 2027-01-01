import { Show } from "solid-js";

import { useFocusScope, useNextPopover } from "./focus";
import { useKeyGuide } from "./keyGuide";
import { StyleKeyHint } from "./style/StyleKeyHint";

/** In a toolbar, shown while Ctrl is held and Ctrl+. leads into it next. */
export const NextKeyHint = () => {
  const scope = useFocusScope();
  const next = useNextPopover();
  const guide = useKeyGuide();
  return (
    <Show when={guide?.ctrlHeld() && scope && next() === scope}>
      <StyleKeyHint class="-left-2.5 bottom-[calc(100%-4px)]"
        aria-hidden="true"
        data-testid="next-key-hint"
      >
        Ctrl+.
      </StyleKeyHint>
    </Show>
  );
};
