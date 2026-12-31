import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

/** Of what holds the runs of a text, edited or not, so that a text keeps its place whichever draws it. */
export const StyleTextBox = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "div"}
      class={cn("min-h-12 leading-relaxed p-2 whitespace-pre-wrap", p.class)}
    />
  );
};
