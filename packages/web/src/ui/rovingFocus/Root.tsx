import { createContext, createEffect, createMemo, createSignal, omit, type ParentProps } from "solid-js";

import { chainDomEventHandler } from "@/web/fn/chainDomEventHandler";
import { bindKeys, useKeyGuide } from "@/web/ui/keyGuide";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

import { ItemKeyHints, type ItemKeyHint } from "./ItemKeyHints";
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

export const Root = <const As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{
  orientation?: "horizontal" | "vertical";
}>>) => {
  const wrappedProps = omit(p, "as", "orientation");
  const items = new Set<RovingItem>();
  const [active, setActive] = createSignal<RovingItem | undefined>(undefined, { ownedWrite: true });
  /** The element of the group, while it has the focus itself. */
  const [group, setGroup] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const focused = () => group() !== undefined;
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
    const { target } = event;
    if (target !== event.currentTarget || !(target instanceof HTMLElement)) return;
    setGroup(() => target);
    settle();
  }, [() => wrappedProps.onFocus]);
  const onBlur = chainDomEventHandler(() => setGroup(undefined), [() => wrappedProps.onBlur]);
  createEffect(() => ({ element: group(), along: orientation() }), ({ element, along }) => element && bindKeys(element, [
    {
      trigger: along === "horizontal" ? "←→" : "↑↓",
      guide: () => (usable().length > 1 ? "項目を選ぶ" : undefined),
      run: (event) => {
        const next = nextItem(usable(), active(), event.key, along);
        if (next) setActive(() => next);
      },
    },
    {
      trigger: "Enter/Space",
      guide: () => (usable().length > 0 ? "選んだ項目を実行" : undefined),
      run: (event) => {
        // One held since before the group had the focus clicks nothing.
        if (!event.repeat) settle()?.element.click();
      },
    },
  ]));

  const keyGuide = useKeyGuide();
  const hints = createMemo((): readonly ItemKeyHint[] => {
    const current = active();
    if (!keyGuide?.ctrlHeld() || !focused() || !current || orientation() !== "horizontal") return [];
    const all = usable();
    const at = all.indexOf(current);
    if (at === -1) return [];
    // None for a key that goes around an end, as the item it leads to is not on that side.
    const [previous, next] = [all[at - 1], all[at + 1]];
    return [
      ...previous ? [{ key: "←", item: previous.element } as const] : [],
      ...next ? [{ key: "→", item: next.element } as const] : [],
    ];
  });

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
        tabindex={wrappedProps.tabindex ?? 0}
        aria-orientation={orientation()}
        aria-activedescendant={focused() ? active()?.element.id : undefined}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        {p.children}
        <ItemKeyHints hints={hints()} />
      </Polymorphic>
    </RovingFocusContext>
  );
};
