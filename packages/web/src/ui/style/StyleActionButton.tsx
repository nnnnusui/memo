import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

/** Smaller by `data-small`. */
export const StyleActionButton = <As extends PolymorphicAs = "button">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "button"}
      class={cn(
        "p-1.5 data-[small]:p-0.5 data-[active]:bg-main/15 focus-visible:bg-main/15 hover:bg-main/15",
        "disabled:opacity-40 rounded-md data-[small]:rounded",
        p.class,
      )}
    />
  );
};
