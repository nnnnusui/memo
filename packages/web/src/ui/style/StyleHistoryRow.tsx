import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

export const StyleHistoryRow = <As extends PolymorphicAs = "button">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "button"}
      class={cn(
        "w-full",
        "px-1 aria-pressed:bg-link/20 hover:bg-main/10 rounded",
        "flex flex-wrap items-baseline gap-x-3",
        "text-left",
        p.class,
      )}
    />
  );
};
