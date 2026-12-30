import { Show } from "solid-js";

import { useFocusScope, useNextPopover } from "./focus";
import { useKeyGuide } from "./keyGuide";
import styles from "./NextKeyHint.module.css";

const hintClass = [
  styles.hint,
  "absolute -left-2.5 bottom-[calc(100%-4px)] px-1 pointer-events-none",
  "bg-base shadow-[2px_2px_0_#000] border border-main/30 font-mono font-bold text-[0.6875rem]/4 text-main whitespace-nowrap",
  "after:absolute after:left-2.5 after:top-full after:w-1.5 after:h-1 after:bg-base after:border-x after:border-b after:border-main/30",
].join(" ");

/** In a toolbar, shown while Ctrl is held and Ctrl+. leads into it next. */
export const NextKeyHint = () => {
  const scope = useFocusScope();
  const next = useNextPopover();
  const guide = useKeyGuide();
  return (
    <Show when={guide?.ctrlHeld() && scope && next() === scope}>
      <kbd class={hintClass}
        aria-hidden="true"
        data-testid="next-key-hint"
      >
        Ctrl+.
      </kbd>
    </Show>
  );
};
