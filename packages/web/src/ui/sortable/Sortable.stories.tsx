import { createSignal, For, omit, Show, type ParentProps } from "solid-js";
import { expect } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

import { cn } from "../../fn/cn";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "../render/Polymorphic";

import { createSortable, type SortedPlace } from ".";

type Entry = { id: string; children?: readonly Entry[] };

/** Its lists are told by the item that holds them. */
const Tree = createSortable<string | null>();

const meta = { component: Tree } satisfies Meta<typeof Tree>;
export default meta;

const without = (entries: readonly Entry[], id: string): readonly Entry[] =>
  entries.filter((each) => each.id !== id).map((each) => (each.children ? { ...each, children: without(each.children, id) } : each));

const find = (entries: readonly Entry[], id: string): Entry | undefined =>
  entries.map((each) => (each.id === id ? each : find(each.children ?? [], id))).find((found) => found !== undefined);

const withPlaced = (entries: readonly Entry[], entry: Entry, { list, after }: SortedPlace<string | null, string>, of: string | null = null): readonly Entry[] => {
  const inner = entries.map((each) => (each.children ? { ...each, children: withPlaced(each.children, entry, { list, after }, each.id) } : each));
  const at = inner.findIndex(({ id }) => id === after) + 1;
  return list === of ? [...inner.slice(0, at), entry, ...inner.slice(at)] : inner;
};

const Selectable = <As extends PolymorphicAs = "li">(p: PolymorphicProps<As, ParentProps<{ selected: boolean; onSelect: () => void; class?: string }>>) => {
  const wrappedProps = omit(p, "as", "selected", "onSelect", "class");
  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "li"}
      role="treeitem"
      tabindex={0}
      class={cn("p-1 data-[dragging]:opacity-40 border border-dim/40 aria-selected:border-link rounded", p.class)}
      aria-selected={p.selected ? "true" : "false"}
      onClick={(event: MouseEvent) => {
        event.stopPropagation();
        p.onSelect();
      }}
    />
  );
};

const Slot = (p: { after: string | null }) => (
  <Tree.Slot class="h-6 border-2 border-dashed border-link rounded"
    as="li"
    role="presentation"
    after={p.after}
  />
);

const Entries = (p: { of: string | null; entries: readonly Entry[]; selected: string | undefined; onSelect: (id: string) => void }) => (
  <Tree.List of={p.of}>
    <Slot after={null} />
    <For each={p.entries} keyed={({ id }) => id}>
      {(entry) => (
        <>
          <Tree.Item as={[Selectable, "li"]}
            id={entry().id}
            aria-label={entry().id}
            selected={p.selected === entry().id}
            onSelect={() => p.onSelect(entry().id)}
          >
            <Tree.Grip class="px-2"
              as="span"
              data-grip={entry().id}
            >⠿</Tree.Grip>
            {entry().id}
            <Show when={entry().children}>
              {(children) => (
                <ul class="ml-6 flex flex-col gap-2"
                  role="group"
                >
                  <Entries of={entry().id} entries={children()} selected={p.selected} onSelect={p.onSelect} />
                </ul>
              )}
            </Show>
          </Tree.Item>
          <Slot after={entry().id} />
        </>
      )}
    </For>
  </Tree.List>
);

const Sample = () => {
  const [entries, setEntries] = createSignal<readonly Entry[]>([
    { id: "a" }, { id: "b", children: [{ id: "c" }, { id: "d" }] }, { id: "e" },
  ]);
  const [selected, setSelected] = createSignal<string>();
  return (
    <Tree onPlace={({ id }, place) => setEntries((all) => {
      const entry = find(all, id);
      return entry ? withPlaced(without(all, id), entry, place) : all;
    })}
    >
      <ul class="w-60 flex flex-col gap-2 text-sm"
        role="tree"
        aria-label="並べ替え"
      >
        <Entries of={null} entries={entries()} selected={selected()} onSelect={(id) => setSelected(id)} />
      </ul>
      <Tree.Ghost class="px-2 py-1 bg-panel border border-dim/40 rounded text-sm">{({ id }) => id}</Tree.Ghost>
    </Tree>
  );
};

const nextFrames = () => new Promise<void>((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
});

/** In the nested order, with brackets around what an item holds. */
const orderOf = (root: Element): string => [...root.children].map((each) => {
  const group = each.querySelector(":scope > [role=group]");
  return each.role === "presentation" ? "_" : `${each.ariaLabel}${group ? `(${orderOf(group)})` : ""}`;
}).join(" ");

export const Nested: StoryObj = {
  render: () => <Sample />,
  play: async ({ canvas, canvasElement }) => {
    const tree = canvas.getByRole("tree");
    const grip = (id: string) => canvasElement.querySelector(`[data-grip=${id}]`)!;
    // A browser captures no pointer that it does not have.
    for (const each of canvasElement.querySelectorAll("[data-grip]")) each.setPointerCapture = () => {};
    const send = (id: string, type: string, x: number, y: number) =>
      grip(id).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y }));
    /** To the upper or the lower part of an item, and does not let go. */
    const drag = async (id: string, to: string, part: "upper" | "lower") => {
      const from = grip(id).getBoundingClientRect();
      send(id, "pointerdown", from.x + 2, from.y + 2);
      const box = canvas.getByRole("treeitem", { name: to }).getBoundingClientRect();
      send(id, "pointermove", from.x + 2, part === "upper" ? box.top + 2 : box.bottom - 2);
      await nextFrames();
      return () => send(id, "pointerup", from.x + 2, part === "upper" ? box.top + 2 : box.bottom - 2);
    };

    const intoList = await drag("a", "c", "lower");
    await expect(orderOf(tree)).toBe("a b(c _ d) e");
    await expect(canvas.getByRole("treeitem", { name: "a" })).toHaveAttribute("data-dragging");
    await expect(document.querySelector("[data-testid=sortable-ghost]")).toHaveTextContent("a");
    intoList();
    await nextFrames();
    await expect(orderOf(tree)).toBe("b(c a d) e");
    await expect(document.querySelector("[data-testid=sortable-ghost]")).toBeNull();

    (await drag("b", "e", "lower"))();
    await nextFrames();
    await expect(orderOf(tree)).toBe("e b(c a d)");
    (await drag("d", "e", "upper"))();
    await nextFrames();
    await expect(orderOf(tree)).toBe("d e b(c a)");

    await drag("d", "a", "lower");
    await expect(orderOf(tree)).toBe("d e b(c a _)");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextFrames();
    await expect(orderOf(tree)).toBe("d e b(c a)");

    // A press that does not move selects.
    grip("a").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await nextFrames();
    await expect(canvas.getByRole("treeitem", { name: "a" })).toHaveAttribute("aria-selected", "true");
  },
};
