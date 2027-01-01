import { createContext, createEffect, createSignal, omit, type ComponentProps } from "solid-js";

import { bindKeys, type KeyBinding } from "@/web/ui/keyGuide";
import { Popover } from "@/web/ui/popover";

/** Tells a toolbar from the others also before its element is there. */
export type BarKey = symbol;

type ToolbarsContextValue = {
  /** Whether it is the one that Tab and Ctrl+. reach: that with the focus, or else the first. */
  reached: (bar: BarKey) => boolean;
  /** The key that leads to it from the one reached. `undefined` for that one, and for one further away. */
  arrowTo: (bar: BarKey) => "↑" | "↓" | undefined;
  /** Returns the release. */
  register: (bar: BarKey, element: HTMLElement) => () => void;
};

/** `null` outside a group. */
export const ToolbarsContext = createContext<ToolbarsContextValue | null>(null);

type Registered = { key: BarKey; element: HTMLElement };

const inPageOrder = (a: Registered, b: Registered) => (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

export const Root = (p: Omit<ComponentProps<typeof Popover.Group>, "onShown"> & {
  /** What other keys do in any of the toolbars. */
  keys?: readonly KeyBinding[] | undefined;
}) => {
  const wrappedProps = omit(p, "keys", "children");
  const [group, setGroup] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const [bars, setBars] = createSignal<readonly Registered[]>([], { ownedWrite: true });
  const [focused, setFocused] = createSignal<BarKey | undefined>(undefined, { ownedWrite: true });

  createEffect(() => ({ element: group(), all: bars(), keys: p.keys }), ({ element, all, keys }) => element && bindKeys(element, [
    {
      trigger: "↑↓",
      keys: ["ArrowUp", "ArrowDown"],
      guide: () => (all.length > 1 ? "上下のツールバーを切り替え" : undefined),
      run: ({ key }) => {
        const at = all.findIndex((bar) => bar.element.contains(document.activeElement));
        all.at((at + (key === "ArrowDown" ? 1 : -1)) % all.length)?.element.focus();
      },
    },
    ...keys ?? [],
  ]));

  return (
    <Popover.Group {...wrappedProps}
      onShown={(element) => setGroup(() => element)}
      onFocusIn={({ target }: FocusEvent) => setFocused(() => bars().find(({ element }) => target instanceof Node && element.contains(target))?.key)}
      onFocusOut={() => setFocused(undefined)}
    >
      <ToolbarsContext
        value={{
          reached: (bar) => (focused() ?? bars()[0]?.key ?? bar) === bar,
          arrowTo: (bar) => {
            const keys = bars().map(({ key }) => key);
            if (!keys.includes(bar)) return undefined;
            const by = keys.indexOf(bar) - keys.indexOf(focused() ?? keys[0] ?? bar);
            if (by === 1) return "↓";
            return by === -1 ? "↑" : undefined;
          },
          register: (key, element) => {
            setBars((all) => [...all, { key, element }].sort(inPageOrder));
            return () => {
              setBars((all) => all.filter((each) => each.key !== key));
            };
          },
        }}
      >
        {p.children}
      </ToolbarsContext>
    </Popover.Group>
  );
};
