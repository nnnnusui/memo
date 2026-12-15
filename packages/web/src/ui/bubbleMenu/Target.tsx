import { createEffect, createSignal, omit } from "solid-js";

import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

import { useBubbleMenu } from "./Root";

/**
 * An element whose selected text opens the menu, rendered as `as` (a `<div>` by default). Offsets of a selection count
 * the characters of its text, so the menu's content belongs outside it.
 */
export const Target = <As extends PolymorphicAs = "div",>(p: PolymorphicProps<As, { ref?: unknown }>) => {
  const wrappedProps = omit(p, "as", "ref");
  const menu = useBubbleMenu();
  const [element, setElement] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  createEffect(element, (element) => {
    if (!element) return;
    return menu.register(element);
  });

  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "div"}
      ref={(element: HTMLElement) => {
        if (typeof p.ref === "function") (p.ref as (element: HTMLElement) => void)(element);
        setElement(() => element);
      }}
    />
  );
};
