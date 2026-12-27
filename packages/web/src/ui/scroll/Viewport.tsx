import { JSX } from "@solidjs/web/jsx-runtime";
import { omit, onCleanup, ParentProps } from "solid-js";

import { Polymorphic, PolymorphicAs, PolymorphicProps } from "@/web/ui/render/Polymorphic";
import { chainDomEventHandler } from "@/web/fn/chainDomEventHandler";
import { cn } from "@/web/fn/cn";
import { useScrollContext } from "./context";

/**
 * The scrolling element, its native scrollbar hidden: `as` makes another element the one scrolled. Its own `ref` and
 * `onScroll` are called too.
 */
export const ViewportFactory = () => <const As extends PolymorphicAs = "div">(p: PolymorphicProps<As, {
  class?: string;
  ref?: (element: HTMLElement) => void;
  onScroll?: JSX.EventHandlerUnion<HTMLElement, Event>;
}>) => {
  const api = useScrollContext();
  const wrappedProps = omit(p, "as", "class", "ref", "onScroll");
  let detach: (() => void) | undefined;
  onCleanup(() => detach?.());
  const ref = (element: HTMLElement) => {
    detach?.();
    detach = api.attachViewport(element);
    p.ref?.(element);
  };
  const onScroll = chainDomEventHandler(api.measure, [() => p.onScroll]);

  return (
    <Polymorphic {...wrappedProps as PolymorphicProps<"div", ParentProps>}
      as={p.as ?? "div"}
      ref={ref}
      class={cn("overflow-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", p.class)}
      onScroll={onScroll}
    />
  );
};
