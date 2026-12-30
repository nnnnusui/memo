import { createEffect, createSignal, createUniqueId, omit, useContext } from "solid-js";

import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

import { RovingFocusContext } from "./Root";

/** `value` names it in its group. Outside a group it is as its element is, with a stop of Tab of its own. */
export const Item = <const As extends PolymorphicAs = "button">(p: PolymorphicProps<As, { value: string }>) => {
  const wrappedProps = omit(p, "as", "value");
  const group = useContext(RovingFocusContext);
  const id = createUniqueId();
  const [element, setElement] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  createEffect(() => ({ value: p.value, element: element() }), ({ value, element }) =>
    (element && group ? group.register({ value, element }) : undefined));

  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "button"}
      ref={(own: HTMLElement) => setElement(() => own)}
      id={id}
      tabindex={group ? -1 : undefined}
      data-active={group?.active() === p.value ? "" : undefined}
    />
  );
};
