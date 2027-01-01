import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

/** Of a row of buttons that floats beside a block. Faint until it is used, or while `data-solid`, as it is over the text around. */
export const StyleBlockBar = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "div"}
      class={cn(
        "p-0.5 bg-base opacity-15 data-[solid]:opacity-100 focus:opacity-100 hover:opacity-100 shadow-lg",
        "shadow-black/50 border border-main/30 rounded-lg transition-opacity data-[solid]:duration-0",
        "flex items-center gap-0.5",
        "font-normal text-xs text-main",
        p.class,
      )}
    />
  );
};
