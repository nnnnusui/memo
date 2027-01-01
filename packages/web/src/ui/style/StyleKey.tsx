import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

export const StyleKey = <As extends PolymorphicAs = "kbd">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "kbd"}
      class={cn(
        "min-w-5",
        "px-1 border border-b-2 border-main/30 rounded",
        "text-center text-[0.6875rem]/4 font-mono text-main",
        p.class,
      )}
    />
  );
};
