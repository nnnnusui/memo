import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import type { PolymorphicAs, PolymorphicProps } from "@/web/ui/render/Polymorphic";

import { StyleBlockRow } from "./StyleBlockRow";

/** `data-heading` is for a heading, and `data-depth` is its `headingDepth`. */
export const StyleTextBlock = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <StyleBlockRow {...wrappedProps}
      as={p.as ?? "div"}
      class={cn(
        "group/text",
        "relative",
        "data-[heading]:font-bold data-[heading]:text-lg data-[heading]:data-[depth=0]:text-2xl",
        "data-[heading]:data-[depth=1]:text-xl",
        p.class,
      )}
    />
  );
};
