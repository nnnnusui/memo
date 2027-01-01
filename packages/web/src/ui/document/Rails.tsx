import { createContext, createEffect, createMemo, createSignal, omit, Show, untrack, useContext, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { useFocusScope, useFocusTree } from "@/web/ui/focus";
import { Polymorphic, type PolymorphicAs } from "@/web/ui/render/Polymorphic";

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

/** In rem, between the text and the rails, for the grip of a text. */
const railGap = 0.625;

/** In rem, from the text to the left of as many rails side by side. */
const railsWidth = (count: number) => railGap + count * railWidth;

const remInPixels = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

/** In pixels, as `border-l-2`. */
const railLine = 2;

/**
 * The line of a part of a body in its gutter, left of those around the part. The part has to be `relative` and to
 * span the gutter. A press on it is one on the part.
 */
const Rail = (p: { as: PolymorphicAs; depth: number; change: string | undefined; focus: "nearest" | "around" | undefined }) => (
  <Polymorphic
    class={cn(
      "col-start-1 col-end-2 absolute inset-y-0 w-2.5 z-1",
      "border-l-2 border-dim/30 data-[change=added]:border-added data-[change=interim]:border-interim",
      "data-[change=removed]:border-accent data-[focus=around]:border-dim/60",
      "data-[focus=nearest]:border-link hover:border-dim/60",
    )}
    as={p.as as "div"}
    style={{ right: `${railsWidth(p.depth)}rem` }}
    aria-hidden="true"
    data-testid="rail"
    data-rail=""
    data-change={p.change}
    data-focus={p.focus}
  />
);

/**
 * Draws the rail of `children` while `shown`, and makes room for it in the gutter around. `change` is how a diff tells
 * the part to have changed, which its color shows in place of the focus. With `over`, it is drawn on the rail of the
 * section around, if any, and takes no room of its own. `as` is of the rail.
 */
export const Railed = (p: ParentProps<{ as?: PolymorphicAs; shown: boolean; over?: boolean; change?: "added" | "removed" | "interim" | undefined }>) => {
  const tree = useFocusTree();
  const scope = useFocusScope();
  const focus = () => {
    if (scope?.kind !== "container" || !tree.holds(scope)) return undefined;
    return tree.container() === scope ? "nearest" : "around";
  };
  const around = useContext(RailStackContext);
  const depth = () => around?.depth() ?? 0;
  // Memos, as the count around may be asked for once more while the part goes, when its props can no longer be read.
  const isOver = () => p.over === true && depth() > 0;
  const own = createMemo(() => (p.shown && !isOver() ? 1 : 0));
  const inside = createRailStack(() => depth() + own());
  const count = createMemo(() => inside.count() + own());
  createEffect(() => around, (stack) => stack?.add(count));
  return (
    <RailStackContext value={inside}>
      <Show when={p.shown}><Rail as={p.as ?? "div"} depth={isOver() ? depth() - 1 : depth()} change={p.change} focus={focus()} /></Show>
      {p.children}
    </RailStackContext>
  );
};

/**
 * How far left of the text the line of the nearest rail around starts, as a length of CSS, for what is laid out from the
 * text. `undefined` without a rail around.
 */
export const useRailAround = () => {
  const stack = useContext(RailStackContext);
  return () => (stack && stack.depth() > 0 ? `${railsWidth(stack.depth())}rem` : undefined);
};

/** How far left of the text the line of the rail of a section here starts, as `useRailAround` tells of the one around. */
export const useRailHere = () => {
  const stack = useContext(RailStackContext);
  return () => `${railsWidth((stack?.depth() ?? 0) + 1)}rem`;
};

/** How far left of the text `x` is in the outermost body `root`, in pixels. */
export const leftOfText = (root: HTMLElement, x: number): number => root.getBoundingClientRect().left + gutterOf(root) - x;

/** Of the rails that may stand there, the one that is `left` of the text, in pixels, from the text outward. `undefined` right of them, as between them and the text. */
export const railAt = (left: number): number | undefined => {
  const beyond = left / remInPixels() - railGap;
  return beyond <= 0 ? undefined : Math.floor(beyond / railWidth);
};

/** Where the line of the rail of `part` ends, in the coordinates of the viewport. */
export const railEndOf = (part: HTMLElement): number | undefined => {
  const rail = part.querySelector(":scope > [data-rail]");
  return rail ? rail.getBoundingClientRect().left + railLine : undefined;
};

/** How wide the gutter that `part` spans is, in pixels. */
export const gutterOf = (part: HTMLElement): number => {
  const inRem = Number.parseFloat(getComputedStyle(part).getPropertyValue("--gutter")) || 0;
  return inRem * remInPixels();
};

/** The grid of a body, with the gutter of its rails when it is not `nested` in another. */
export const BodyGrid = (p: ParentProps<{
  nested: boolean;
  class?: string;
  ref?: (element: HTMLElement) => void;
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
        style={{ "--gutter": p.nested ? undefined : `${railsWidth(stack.count())}rem` }}
        data-nested={p.nested ? "" : undefined}
      >
        {p.children}
      </div>
    </RailStackContext>
  );
};
