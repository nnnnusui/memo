import type { JSX } from "@solidjs/web";
import { createContext, createEffect, createSignal, For, Show, useContext, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Icon } from "@/web/ui/icon";
import { Scroll } from "@/web/ui/scroll";
import { notificationIcon } from "@/web/ui/icon/names";

/** How long the toasts stay out, once the last arrives or they are left, before they are put away behind the icon. */
const toastMs = 8000;

/** How many cards are drawn behind the front toast at most, to show that there are more. */
const stackDepth = 2;

/** How far each card behind is shifted up and to the left, in pixels: just enough to show its edge. */
const stackShift = 3;

/** The surface of a toast: the background of the page. */
const surface = "bg-base rounded";

/** The surface of a card behind the front toast, a step lighter, so its shifted edge shows beside the front one. */
const cardSurface = "bg-[color-mix(in_srgb,var(--color-base),var(--color-main)_14%)] rounded";

/**
 * One notice: `title`, such as the client it is about, `body`, and `actions`, small buttons at its top right, rendered
 * while the toast shows, so they follow what it tells of. A toast has no close button of its own: one of its actions
 * closes it, with the function `show` gave, such as discarding the rejected operation it tells of.
 */
export type Toast = { title: string; body: () => JSX.Element; actions: () => JSX.Element };

/** Shows a toast and gives the function that closes it. */
export type Toasts = { show: (toast: Toast) => () => void };

const ToastContext = createContext<Toasts>();

/** No toasts outside a `ToastProvider`: showing one does nothing. */
const none: Toasts = { show: () => () => {} };

/** The toasts of the page the calling component is in. */
export const useToasts = (): Toasts => useContext(ToastContext) ?? none;

type Shown = Toast & { id: number };

/**
 * One toast, small and quiet, as toasts are easily missed: they are where the notices missed are picked up in the end,
 * rather than what is to be noticed. A toast `folded` behind the newest is not drawn; it stays in the page, so that
 * the newest is the same element folded and spread, and a press on it that spreads the stack still reaches it.
 */
const ToastItem = (props: { toast: Shown; folded: boolean }) => (
  <li
    class={cn(
      "relative w-56",
      "p-2",
      "data-[folded]:hidden",
      surface,
      "motion-safe:animate-pop-in",
      "flex flex-col gap-0.5",
      "text-[0.625rem] text-main",
    )}
    role="status"
    data-folded={props.folded}
  >
    <div class="flex items-center gap-2">
      <span class="font-bold">{props.toast.title}</span>
      <span class="ml-auto">{props.toast.actions()}</span>
    </div>
    {props.toast.body()}
  </li>
);

/**
 * The cards drawn behind the front toast while the stack is folded, one for each other toast up to `stackDepth`, each
 * shifted up and to the left: cards rather than the toasts themselves, so each has the size of the front one.
 */
const StackCards = (props: { count: number }) => (
  <For each={Array.from({ length: Math.min(props.count, stackDepth) }, (_, index) => Math.min(props.count, stackDepth) - index)}>
    {(depth) => (
      <li class={cn("absolute inset-0", cardSurface)}
        style={{ transform: `translate(${-depth * stackShift}px, ${-depth * stackShift}px)` }}
        aria-hidden="true"
        data-testid="toast-stack-card"
      />
    )}
  </For>
);

/**
 * Gives the components below the toasts of the page, at the bottom right of the screen, outside any pane, as the
 * panes share one screen: a notice icon, always in front, with a badge of their count, and the toasts to its left,
 * which the icon brings out and puts away. Folded, the newest shows in front of cards that tell there are more; they
 * spread into a list, the newest at the bottom, scrolled within a maximum height by a scrollbar of its own, while the
 * focus is in them, as after a click on them, also as one of them is closed; hovering them only holds them out. They stay out for one period, `toastMs`, from when the last
 * arrives, when the icon brings them out, or when they are left, and are then put away.
 * A toast is gone only once it is closed.
 */
export const ToastProvider = (props: ParentProps) => {
  const [toasts, setToasts] = createSignal<readonly Shown[]>([]);
  const [out, setOut] = createSignal(false);
  const [hovered, setHovered] = createSignal(false);
  const [expanded, setExpanded] = createSignal(false);
  /** Counts the times the toasts are brought out, so each one starts the period anew. */
  const [shownAt, setShownAt] = createSignal(0);
  let next = 0;
  const bringOut = () => {
    setOut(true);
    setShownAt((n) => n + 1);
  };
  const putAway = () => {
    setOut(false);
    setHovered(false);
    setExpanded(false);
  };
  let stack: HTMLElement | undefined;
  const close = (id: number) => {
    // The focus moves to the stack first, so that it stays in it as the toast pressed in goes, and the stack stays spread.
    if (stack?.contains(document.activeElement)) stack.focus();
    const rest = toasts().filter((toast) => toast.id !== id);
    setToasts(rest);
    if (rest.length === 0) putAway();
  };
  const value: Toasts = {
    show: (toast) => {
      const id = next++;
      setToasts((current) => [...current, { ...toast, id }]);
      bringOut();
      return () => close(id);
    },
  };
  createEffect(
    () => ({ running: out() && !hovered() && !expanded() && toasts().length > 0, shown: shownAt() }),
    ({ running }) => {
      if (!running) return;
      const timer = setTimeout(putAway, toastMs);
      return () => clearTimeout(timer);
    },
  );
  const newest = () => toasts().at(-1);
  // Spread, the list opens at its end, where the newest is.
  createEffect(expanded, (spread) => {
    if (spread && stack) stack.scrollTop = stack.scrollHeight;
  });
  const count = () => toasts().length;

  return (
    <ToastContext value={value}>
      {props.children}
      <section class="fixed right-4 bottom-4 z-[1100] flex items-end gap-2"
        aria-label="通知"
      >
        <Show when={out() && count() > 0}>
          <Scroll class="relative">
            <Scroll.Viewport
              class={cn(
                "relative data-[expanded]:max-h-[60vh]",
                "outline-none",
                "flex flex-col gap-1 data-[folded]:overflow-visible overscroll-contain",
              )}
              as="ul"
              ref={(element) => (stack = element)}
              tabindex="0"
              data-testid="toast-stack"
              data-expanded={expanded()}
              data-folded={!expanded()}
              onPointerEnter={() => setHovered(true)}
              onPointerLeave={() => setHovered(false)}
              onFocusIn={() => setExpanded(true)}
              onFocusOut={(event: FocusEvent) => {
                const to = event.relatedTarget;
                if (!(to instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(to))) setExpanded(false);
              }}
            >
              <Show when={!expanded()}>
                <StackCards count={count() - 1} />
              </Show>
              <For each={toasts()} keyed={(toast) => toast.id}>
                {(toast) => (
                  <ToastItem toast={toast()} folded={!expanded() && toast() !== newest()} />
                )}
              </For>
            </Scroll.Viewport>
            <Show when={expanded()}>
              <Scroll.Track class="absolute top-0 -right-1.5 bottom-0 w-1">
                <Scroll.Thumb class="bg-main/30 hover:bg-main/50 rounded-full" />
              </Scroll.Track>
            </Show>
          </Scroll>
        </Show>
        <button
          class={cn(
            "shrink-0 relative",
            "p-2 bg-base shadow-xl border border-main/30 rounded-full",
            "text-lg/none text-main hover:text-link",
          )}
          type="button"
          aria-label={count() > 0 ? `通知があります (${count()} 件)` : "通知"}
          aria-expanded={out() && count() > 0 ? "true" : "false"}
          title={count() > 0 ? "通知があります" : "通知はありません"}
          data-testid="notification-icon"
          onClick={() => (out() ? putAway() : bringOut())}
        >
          <Icon icon={notificationIcon} />
          <Show when={count() > 0}>
            <span class="absolute -top-1 -right-1 min-w-4 h-4 px-1 bg-accent rounded-full text-[10px]/4 text-base"
              data-testid="notification-badge"
            >
              {count()}
            </span>
          </Show>
        </button>
      </section>
    </ToastContext>
  );
};
