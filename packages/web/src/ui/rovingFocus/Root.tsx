import { createContext, createSignal, omit, type ParentProps } from "solid-js";

import { chainDomEventHandler } from "@/web/fn/chainDomEventHandler";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

import { nextItem } from "./nextItem";

type RovingItem = { value: string; element: HTMLElement };

type RovingFocusContextValue = {
  /** The active item, while the group has the focus. */
  active: () => string | undefined;
  /** Returns the release. */
  register: (item: RovingItem) => () => void;
};

/** `null` outside a group. */
export const RovingFocusContext = createContext<RovingFocusContextValue | null>(null);

export const Root = <As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{
  orientation?: "horizontal" | "vertical";
}>>) => {
  const wrappedProps = omit(p, "as", "orientation");
  const items = new Set<RovingItem>();
  const [active, setActive] = createSignal<RovingItem | undefined>(undefined, { ownedWrite: true });
  const [focused, setFocused] = createSignal(false, { ownedWrite: true });
  const orientation = () => p.orientation ?? "horizontal";

  /** Those that can be used, in the order of the page. */
  const usable = () => [...items]
    .filter(({ element }) => !element.matches(":disabled, [aria-disabled=true]"))
    .sort((a, b) => (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  /** The first in place of one that is gone or cannot be used any more. */
  const settle = () => {
    const all = usable();
    const current = active();
    const settled = current && all.includes(current) ? current : all[0];
    setActive(() => settled);
    return settled;
  };

  const onFocus = chainDomEventHandler((event: FocusEvent) => {
    if (event.target !== event.currentTarget) return;
    setFocused(true);
    settle();
  }, [() => wrappedProps.onFocus]);
  const onBlur = chainDomEventHandler(() => setFocused(false), [() => wrappedProps.onBlur]);
  const onKeyDown = chainDomEventHandler((event: KeyboardEvent) => {
    if (event.target !== event.currentTarget || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === "Enter" || event.key === " ") {
      // One held since before the group had the focus clicks nothing.
      if (!event.repeat) settle()?.element.click();
    } else {
      const next = nextItem(usable(), active(), event.key, orientation());
      if (!next) return;
      setActive(() => next);
    }
    event.preventDefault();
    event.stopPropagation();
  }, [() => wrappedProps.onKeyDown]);

  return (
    <RovingFocusContext
      value={{
        active: () => (focused() ? active()?.value : undefined),
        register: (item) => {
          items.add(item);
          return () => {
            items.delete(item);
            // An action may replace the items, the active one included.
            queueMicrotask(() => {
              if (focused() && active() === item) settle();
            });
          };
        },
      }}
    >
      <Polymorphic {...wrappedProps}
        as={p.as ?? "div"}
        tabindex={0}
        aria-orientation={orientation()}
        aria-activedescendant={focused() ? active()?.element.id : undefined}
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
      />
    </RovingFocusContext>
  );
};
