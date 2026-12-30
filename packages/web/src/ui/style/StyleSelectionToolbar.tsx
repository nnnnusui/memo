import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import type { PolymorphicAs, PolymorphicProps } from "@/web/ui/render/Polymorphic";
import popIn from "@/web/ui/popIn.module.css";

import { StyleFocusedGroup } from "./StyleFocusedGroup";

/** Inverted colors and a short pop-in have it noticed when it appears over the text. */
export const StyleSelectionToolbar = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <StyleFocusedGroup {...wrappedProps}
      as={p.as ?? "div"}
      class={cn(
        "bg-main shadow-lg shadow-black/50 rounded-lg",
        popIn.popIn,
        "flex items-center gap-0.5",
        "text-[var(--color-base)]",
        "data-[side=bottom]:[--pop-in-from:-4px]",
        p.class,
      )}
    />
  );
};
