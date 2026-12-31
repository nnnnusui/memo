import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

/** Of a `RovingFocus`, whose items show only which one is active. */
export const StyleFocusedGroup = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "div"}
      class={cn("outline-0 focus:outline-2 outline-main focus:outline-offset-1", p.class)}
    />
  );
};
