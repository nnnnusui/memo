import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

import styles from "./StyleNextKey.module.css";

/** Drawn as a balloon, whose tail is 14px from its left. */
export const StyleNextKey = <As extends PolymorphicAs = "kbd">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "kbd"}
      class={cn(
        styles.hint,
        "pointer-events-none",
        "absolute after:absolute after:top-full after:left-2.5 after:w-1.5 after:h-1",
        "px-1 bg-base after:bg-base shadow-[2px_2px_0_#000] border after:border-x after:border-b",
        "border-main/30 after:border-main/30",
        "whitespace-nowrap font-bold text-[0.6875rem]/4 font-mono text-main",
        p.class,
      )}
    />
  );
};
