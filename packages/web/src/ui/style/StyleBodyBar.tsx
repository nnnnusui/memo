import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

/** Above an outermost body that shows something else than the present, and in view wherever that is scrolled to. */
export const StyleBodyBar = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "div"}
      class={cn(
        "sticky top-0 z-10",
        "px-2 py-1 bg-base border border-link/40 rounded",
        "flex flex-wrap items-center gap-2",
        "text-sm",
        p.class,
      )}
    />
  );
};
