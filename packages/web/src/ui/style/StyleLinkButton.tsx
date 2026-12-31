import { omit, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

export const StyleLinkButton = <As extends PolymorphicAs = "button">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "button"}
      class={cn("px-2 py-0.5 hover:bg-link/10 disabled:opacity-50 border border-link/60 rounded text-sm text-link", p.class)}
    />
  );
};
