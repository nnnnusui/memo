import { omit, ParentProps } from "solid-js";

import { Polymorphic, PolymorphicAs, PolymorphicProps } from "@/web/ui/render/Polymorphic";
import { cn } from "@/web/fn/cn";
import { useScrollContext } from "./context";

/** The thumb on the track, placed and sized by the scroll; dragged to scroll. */
export const ThumbFactory = () => <const As extends PolymorphicAs = "div">(p: PolymorphicProps<As, { class?: string }>) => {
  const api = useScrollContext();
  const wrappedProps = omit(p, "as", "class");

  return (
    <Polymorphic {...wrappedProps as PolymorphicProps<"div", ParentProps>}
      as={p.as ?? "div"}
      data-scroll-thumb=""
      class={cn("absolute inset-x-0", p.class)}
      style={{ top: `${api.thumb().top}px`, height: `${api.thumb().height}px` }}
    />
  );
};
