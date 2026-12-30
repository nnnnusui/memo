import { createContext, createEffect, createSignal, omit, Show, untrack, useContext, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { useFocusScope, useFocusTree } from "@/web/ui/focus";

/** Of the rails in a body: how many stand around it, `depth`, and how many side by side in it at most, by what each part of it needs. */
export type RailStack = { depth: () => number; count: () => number; add: (count: () => number) => () => void };

export const createRailStack = (depth: () => number = () => 0): RailStack => {
  const [parts, setParts] = createSignal<readonly (() => number)[]>([], { ownedWrite: true });
  return {
    depth,
    count: () => Math.max(0, ...parts().map((part) => part())),
    add: (count) => {
      setParts((all) => [...all, count]);
      return () => setParts((all) => all.filter((each) => each !== count));
    },
  };
};

/** `null` outside a body. */
export const RailStackContext = createContext<RailStack | null>(null);

/** In rem, as `w-2.5`. */
const railWidth = 0.625;

/** In pixels, as `border-l-2`. */
const railLine = 2;

const railClass = [
  "absolute inset-y-0 z-1 col-start-1 col-end-2 w-2.5 border-l-2 border-dim/30 hover:border-dim/60",
  "data-[focus=around]:border-dim/60 data-[focus=nearest]:border-link",
  "data-[change=added]:border-added data-[change=removed]:border-accent",
].join(" ");

/**
 * The line of a part of a body in its gutter, left of those around the part. The part has to be `relative` and to
 * span the gutter. A press on it is one on the part.
 */
const Rail = (p: { depth: number; change: string | undefined; focus: "nearest" | "around" | undefined }) => (
  <div class={railClass}
    style={{ right: `${p.depth * railWidth}rem` }}
    aria-hidden="true"
    data-testid="rail"
    data-rail=""
    data-change={p.change}
    data-focus={p.focus}
  />
);

/**
 * Draws the rail of `children` while `shown`, and makes room for it in the gutter around. `change` is how a diff tells
 * the part to have changed, which its color shows in place of the focus.
 */
export const Railed = (p: ParentProps<{ shown: boolean; change?: "added" | "removed" | undefined }>) => {
  const tree = useFocusTree();
  const scope = useFocusScope();
  const focus = () => {
    if (scope?.kind !== "container" || !tree.holds(scope)) return undefined;
    return tree.container() === scope ? "nearest" : "around";
  };
  const around = useContext(RailStackContext);
  const depth = () => around?.depth() ?? 0;
  const inside = createRailStack(() => depth() + (p.shown ? 1 : 0));
  createEffect(() => around, (stack) => stack?.add(() => inside.count() + (p.shown ? 1 : 0)));
  return (
    <RailStackContext value={inside}>
      <Show when={p.shown}><Rail depth={depth()} change={p.change} focus={focus()} /></Show>
      {p.children}
    </RailStackContext>
  );
};

/** Where the line of the rail of `part` ends, in the coordinates of the viewport. */
export const railEndOf = (part: HTMLElement): number | undefined => {
  const rail = part.querySelector(":scope > [data-rail]");
  return rail ? rail.getBoundingClientRect().left + railLine : undefined;
};

/** How wide the gutter that `part` spans is, in pixels. */
export const gutterOf = (part: HTMLElement): number => {
  const inRem = Number.parseFloat(getComputedStyle(part).getPropertyValue("--gutter")) || 0;
  return inRem * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
};

/** The grid of a body, with the gutter of its rails when it is not `nested` in another. */
export const BodyGrid = (p: ParentProps<{
  nested: boolean;
  class?: string;
  "aria-busy"?: "true" | undefined;
} & Record<`data-${string}`, string | undefined>>) => {
  const wrappedProps = omit(p, "nested", "class", "children");
  const around = useContext(RailStackContext);
  const stack = (untrack(() => p.nested) ? around : null) ?? createRailStack();
  return (
    <RailStackContext value={stack}>
      <div {...wrappedProps}
        class={cn(
          "data-[nested]:col-span-2",
          "grid grid-cols-[var(--gutter)_minmax(0,1fr)] data-[nested]:grid-cols-subgrid gap-y-2",
          p.class,
        )}
        style={{ "--gutter": p.nested ? undefined : `${stack.count() * railWidth}rem` }}
        data-nested={p.nested ? "" : undefined}
      >
        {p.children}
      </div>
    </RailStackContext>
  );
};
