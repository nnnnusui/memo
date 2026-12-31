import { Show } from "solid-js";

import { cn } from "@/web/fn/cn";

import { useFocusScope, useNextPopover } from "./focus";
import { useKeyGuide } from "./keyGuide";
import styles from "./NextKeyHint.module.css";

/** In a toolbar, shown while Ctrl is held and Ctrl+. leads into it next. */
export const NextKeyHint = () => {
  const scope = useFocusScope();
  const next = useNextPopover();
  const guide = useKeyGuide();
  return (
    <Show when={guide?.ctrlHeld() && scope && next() === scope}>
      <kbd
        class={cn(
          styles.hint,
          "pointer-events-none",
          "absolute after:absolute after:top-full -left-2.5 after:left-2.5 bottom-[calc(100%-4px)] after:w-1.5",
          "after:h-1",
          "px-1 bg-base after:bg-base shadow-[2px_2px_0_#000] border after:border-x after:border-b",
          "border-main/30 after:border-main/30",
          "whitespace-nowrap font-bold text-[0.6875rem]/4 font-mono text-main",
        )}
        aria-hidden="true"
        data-testid="next-key-hint"
      >
        Ctrl+.
      </kbd>
    </Show>
  );
};
