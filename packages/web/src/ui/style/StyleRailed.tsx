import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import type { PolymorphicAs, PolymorphicProps } from "@/web/ui/render/Polymorphic";

import { StyleBlockRow } from "./StyleBlockRow";

/** Of a part that may have a rail. */
export const StyleRailed = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <StyleBlockRow {...wrappedProps}
      as={p.as ?? "div"}
      class={cn("relative outline-none", p.class)}
    />
  );
};
