import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

/** Of a row of buttons that floats beside a block, over the text around it. */
export const StyleBlockBar = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "div"}
      class={cn(
        "p-0.5 bg-base shadow-lg shadow-black/50 border border-main/30 rounded-lg",
        "flex items-center gap-0.5",
        "font-normal text-xs text-main",
        p.class,
      )}
    />
  );
};
