import { Show } from "solid-js";

import { useFocusScope, useFocusTree } from "./focus";
import { useKeyGuide } from "./keyGuide";
import { StyleNextKey } from "./style/StyleNextKey";
import { useArrowToBar } from "./toolbars";

/** In one of several toolbars, shown while Ctrl is held and the key leads into it from another of them. */
export const ArrowKeyHint = () => {
  const tree = useFocusTree();
  const scope = useFocusScope();
  const guide = useKeyGuide();
  const arrow = useArrowToBar();
  const shown = () => (guide?.ctrlHeld() && scope && tree.within(scope) ? arrow() : undefined);
  return (
    <Show when={shown()}>
      {(key) => (
        <StyleNextKey class="-left-2.5 bottom-[calc(100%-4px)]"
          aria-hidden="true"
          data-testid="arrow-key-hint"
        >
          {key()}
        </StyleNextKey>
      )}
    </Show>
  );
};
