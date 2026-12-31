import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

export const StyleDimButton = <As extends PolymorphicAs = "button">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "button"}
      class={cn("px-2 py-0.5 border border-dim/40 rounded text-sm text-dim hover:text-main", p.class)}
    />
  );
};
