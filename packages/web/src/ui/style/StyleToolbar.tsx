import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import type { PolymorphicAs, PolymorphicProps } from "@/web/ui/render/Polymorphic";

import { StyleFocusedGroup } from "./StyleFocusedGroup";

export const StyleToolbar = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <StyleFocusedGroup {...wrappedProps}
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
