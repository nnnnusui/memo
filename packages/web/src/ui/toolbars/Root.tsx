import { createContext, createEffect, createSignal, omit, type ComponentProps } from "solid-js";

import { bindKeys, type KeyBinding } from "@/web/ui/keyGuide";
import { Popover } from "@/web/ui/popover";

type ToolbarsContextValue = {
  /** Whether it is the one that Tab and Ctrl+. reach: that with the focus, or else the first. */
  reached: (bar: HTMLElement) => boolean;
  /** The key that leads to it from the one reached. `undefined` for that one, and for one further away. */
  arrowTo: (bar: HTMLElement) => "↑" | "↓" | undefined;
  /** Returns the release. */
  register: (bar: HTMLElement) => () => void;
};

/** `null` outside a group. */
export const ToolbarsContext = createContext<ToolbarsContextValue | null>(null);

const inPageOrder = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

export const Root = (p: Omit<ComponentProps<typeof Popover.Group>, "onShown"> & {
  /** What other keys do in any of the toolbars. */
  keys?: readonly KeyBinding[] | undefined;
}) => {
  const wrappedProps = omit(p, "keys", "children");
  const [group, setGroup] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const [bars, setBars] = createSignal<readonly HTMLElement[]>([], { ownedWrite: true });
  const [focused, setFocused] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });

  createEffect(() => ({ element: group(), all: bars(), keys: p.keys }), ({ element, all, keys }) => element && bindKeys(element, [
    {
      trigger: "↑↓",
      keys: ["ArrowUp", "ArrowDown"],
      guide: () => (all.length > 1 ? "上下のツールバーを切り替え" : undefined),
      run: ({ key }) => {
        const at = all.findIndex((bar) => bar.contains(document.activeElement));
        all.at((at + (key === "ArrowDown" ? 1 : -1)) % all.length)?.focus();
      },
    },
    ...keys ?? [],
  ]));

  return (
    <Popover.Group {...wrappedProps}
      onShown={(element) => setGroup(() => element)}
      onFocusIn={({ target }: FocusEvent) => setFocused(() => bars().find((bar) => target instanceof Node && bar.contains(target)))}
      onFocusOut={() => setFocused(undefined)}
    >
      <ToolbarsContext
        value={{
          reached: (bar) => (focused() ?? bars()[0] ?? bar) === bar,
          arrowTo: (bar) => {
            const from = bars().indexOf(focused() ?? bars()[0] ?? bar);
            const by = bars().indexOf(bar) - from;
            if (by === 1) return "↓";
            return by === -1 ? "↑" : undefined;
          },
          register: (bar) => {
            setBars((all) => [...all, bar].sort(inPageOrder));
            return () => {
              setBars((all) => all.filter((each) => each !== bar));
            };
          },
        }}
      >
        {p.children}
      </ToolbarsContext>
    </Popover.Group>
  );
};
