import type { JSX } from "@solidjs/web";
import { createContext, createEffect, createSignal, onCleanup, useContext, type Accessor, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { placeAboveStart } from "@/web/fn/place";
import { Popover } from "@/web/ui/popover";

/** How long the toolbar stays after the pointer or the focus leaves the block, so that it can be reached. */
const leaveDelayMs = 150;

/** The attribute that marks the element of a block, so that a block inside another is told from it. */
const blockAttribute = "data-block";

/** Whether `target` is in `block` itself, rather than in a block inside it, such as a block of an embedded section. */
const inOwnBlock = (block: HTMLElement, target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(`[${blockAttribute}]`) === block;

/**
 * The toolbars shown together, such as those of the blocks of a body and of the bodies embedded in it: the one that is
 * pointed at, at its block or itself, if any.
 */
type Group = { pointed: Accessor<symbol | undefined>; point: (toolbar: symbol | undefined) => void };

const GroupContext = createContext<Group | null>(null);

/**
 * Makes the toolbars inside one group, unless they are in one already, so that one of them shows at a time.
 * @example
 *   <BlockToolbar.Group><For each={blocks()}>{(block) => <BlockToolbar ...>...</BlockToolbar>}</For></BlockToolbar.Group>
 */
const Group = (p: ParentProps) => {
  const outer = useContext(GroupContext);
  if (outer) return <>{p.children}</>;
  const [pointed, point] = createSignal<symbol | undefined>(undefined, { ownedWrite: true });
  return <GroupContext value={{ pointed, point: (toolbar) => point(() => toolbar) }}>{p.children}</GroupContext>;
};

/**
 * A block of a body, with `actions` in a toolbar floated over its top left corner, placed as the toolbar on a
 * selection and the tooltips of marks are, by `Popover`. The toolbar shows while the block itself is hovered or the
 * toolbar is, staying a moment after either is left, and while the block itself holds the focus and no toolbar of its
 * `Group` is pointed at; not for a block inside it, so that one toolbar of a group shows at a time. Pressing in it keeps the focus and the caret where they are.
 * `onFocusOut` is called when the focus leaves the block for somewhere outside it.
 * @example
 *   <BlockToolbar actions={<button type="button">見出し</button>}><TextChunkView ... /></BlockToolbar>
 */
const BlockToolbarView = (p: ParentProps<{
  actions: JSX.Element;
  /** Whether the toolbar may show, such as while the body is written. */
  enabled: boolean;
  class?: string;
  onFocusOut?: () => void;
}> & Record<`data-${string}`, string | number | undefined>) => {
  const [hovered, setHovered] = createSignal(false, { ownedWrite: true });
  const [focused, setFocused] = createSignal(false, { ownedWrite: true });
  const [onToolbar, setOnToolbar] = createSignal(false, { ownedWrite: true });
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Sets `set` now when `value` holds, and after the delay when it does not. */
  const later = (key: string, set: (value: boolean) => void, value: boolean) => {
    clearTimeout(timers.get(key));
    if (value) set(true);
    else timers.set(key, setTimeout(() => set(false), leaveDelayMs));
  };
  onCleanup(() => {
    for (const timer of timers.values()) clearTimeout(timer);
  });
  const group = useContext(GroupContext);
  const self = Symbol("toolbar");
  const pointed = () => hovered() || onToolbar();
  createEffect(pointed, (now) => {
    if (now) group?.point(self);
    else if (group?.pointed() === self) group.point(undefined);
  });
  onCleanup(() => {
    if (group?.pointed() === self) group.point(undefined);
  });
  const open = () => {
    if (!p.enabled) return false;
    const current = group ? group.pointed() : pointed() ? self : undefined;
    return current === self || (current === undefined && focused());
  };
  const dataProps = () => Object.fromEntries(Object.entries(p).filter(([key]) => key.startsWith("data-")));

  return (
    <Popover
      open={open()}
      onOpenChange={(opened) => {
        if (opened) return;
        setHovered(false);
        setFocused(false);
        setOnToolbar(false);
      }}
    >
      <div {...dataProps()}
        ref={(element: HTMLElement) => setAnchor(() => element)}
        class={p.class}
        {...{ [blockAttribute]: "" }}
        onPointerOver={(event: PointerEvent) => {
          const block = anchor();
          if (block) later("hover", setHovered, inOwnBlock(block, event.target));
        }}
        onPointerLeave={() => later("hover", setHovered, false)}
        onFocusIn={(event: FocusEvent) => {
          const block = anchor();
          if (block) later("focus", setFocused, inOwnBlock(block, event.target));
        }}
        onFocusOut={(event: FocusEvent) => {
          const next = event.relatedTarget;
          const block = anchor();
          if (next instanceof Node && block?.contains(next)) return;
          later("focus", setFocused, false);
          p.onFocusOut?.();
        }}
      >
        {p.children}
      </div>
      <Popover.Content
        class={cn(
          "p-0.5 bg-base shadow-lg shadow-black/50 border border-main/30 rounded-lg",
          "flex items-center gap-0.5",
          "font-normal text-xs text-main",
        )}
        anchor={anchor()}
        place={placeAboveStart}
        gap={4}
        takeFocus={false}
        role="toolbar"
        aria-label="ブロックの操作"
        onPointerEnter={() => later("toolbar", setOnToolbar, true)}
        onPointerLeave={() => later("toolbar", setOnToolbar, false)}
        // Pressing an action keeps the caret in the text, as the toolbar on a selection does.
        onMouseDown={(event: MouseEvent) => event.preventDefault()}
      >
        {p.actions}
      </Popover.Content>
    </Popover>
  );
};

/** A block with its floated toolbar, and `Group`, which the toolbars of a body share. */
export const BlockToolbar = Object.assign(BlockToolbarView, { Group });
