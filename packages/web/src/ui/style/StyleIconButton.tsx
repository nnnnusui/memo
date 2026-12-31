import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

export const StyleIconButton = <As extends PolymorphicAs = "button">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "button"}
      class={cn(
        "shrink-0",
        "p-1 aria-expanded:bg-link/15 aria-pressed:bg-link/15 data-[active]:bg-main/10",
        "focus-visible:bg-main/10 hover:bg-main/10 disabled:opacity-40 rounded",
        "text-base/none text-dim aria-expanded:text-link aria-pressed:text-link data-[active]:text-main",
        "hover:text-main",
        p.class,
      )}
    />
  );
};
