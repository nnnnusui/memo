import { Show } from "solid-js";

import { useFocusScope, useNextPopover } from "./focus";
import { useKeyGuide } from "./keyGuide";
import { StyleNextKey } from "./style/StyleNextKey";

/** In a toolbar, shown while Ctrl is held and Ctrl+. leads into it next. */
export const NextKeyHint = () => {
  const scope = useFocusScope();
  const next = useNextPopover();
  const guide = useKeyGuide();
  return (
    <Show when={guide?.ctrlHeld() && scope && next() === scope}>
      <StyleNextKey class="-left-2.5 bottom-[calc(100%-4px)]"
        aria-hidden="true"
        data-testid="next-key-hint"
      >
        Ctrl+.
      </StyleNextKey>
    </Show>
  );
};
