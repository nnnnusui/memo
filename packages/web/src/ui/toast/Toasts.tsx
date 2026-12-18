import type { JSX } from "@solidjs/web";
import { createContext, createEffect, createSignal, For, Show, useContext, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Icon } from "@/web/ui/icon";
import { notificationIcon } from "@/web/ui/icon/names";

/** How long the toasts stay out, once the last arrives or they are left, before they are put away behind an icon. */
const toastMs = 8000;

/** How many toasts show in the stack, the newest in front; the others are behind them, until it is expanded. */
const stackDepth = 3;

/**
 * One notice: `title`, such as the client it is about, and `body`, rendered while the toast shows, so it can hold
 * buttons that follow what it tells of.
 */
export type Toast = { title: string; body: () => JSX.Element };

/** Shows a toast and gives the function that closes it. */
export type Toasts = { show: (toast: Toast) => () => void };

const ToastContext = createContext<Toasts>();

/** No toasts outside a `ToastProvider`: showing one does nothing. */
const none: Toasts = { show: () => () => {} };

/** The toasts of the page the calling component is in. */
export const useToasts = (): Toasts => useContext(ToastContext) ?? none;

type Shown = Toast & { id: number };

/**
 * One toast of the stack, `depth` behind the newest: a toast behind is drawn higher and smaller, and one deeper than
 * `stackDepth` is not drawn, until the stack is expanded.
 */
const ToastItem = (props: { toast: Shown; depth: number; expanded: boolean; onClose: () => void }) => {
  const style = () => {
    if (props.expanded) return {};
    return {
      transform: `translateY(${-props.depth * 10}px) scale(${1 - props.depth * 0.05})`,
      "z-index": `${stackDepth - props.depth}`,
    };
  };
  return (
    <li
      class={cn(
        "data-[stacked]:[grid-area:1/1]",
        "data-[hidden]:invisible data-[stacked]:self-end w-80 origin-bottom",
        "p-3 bg-base shadow-xl border border-accent/60 rounded transition-transform duration-200",
        "motion-safe:animate-pop-in",
        "flex flex-col gap-1",
        "text-sm text-main",
      )}
      style={style()}
      role="status"
      aria-hidden={!props.expanded && props.depth > 0 ? "true" : undefined}
      data-stacked={!props.expanded}
      data-hidden={!props.expanded && props.depth >= stackDepth}
    >
      <div class="flex items-center gap-2">
        <span class="font-bold">{props.toast.title}</span>
        <button class="ml-auto text-xs text-dim hover:text-main"
          type="button"
          aria-label="通知を閉じる"
          onClick={() => props.onClose()}
        >
          ✕
        </button>
      </div>
      {props.toast.body()}
    </li>
  );
};

/**
 * Gives the components below the toasts of the page, at the bottom right of the screen, outside any pane, as the
 * panes share one screen. They are stacked, the newest in front, and spread into a list while the pointer or the focus
 * is on them. They stay out for one period, `toastMs`, from when the last arrives or when they are left, and are then
 * put away behind an icon with a badge that says there are notices; pressing it brings them out again. A toast is gone
 * only once it is closed.
 */
export const ToastProvider = (props: ParentProps) => {
  const [toasts, setToasts] = createSignal<readonly Shown[]>([]);
  const [out, setOut] = createSignal(false);
  const [hovered, setHovered] = createSignal(false);
  const [focused, setFocused] = createSignal(false);
  /** Counts the arrivals, so each one starts the period anew. */
  const [arrivals, setArrivals] = createSignal(0);
  const expanded = () => hovered() || focused();
  let next = 0;
  const close = (id: number) => {
    const rest = toasts().filter((toast) => toast.id !== id);
    setToasts(rest);
    // Nothing is left to be over or focused on.
    if (rest.length === 0) {
      setHovered(false);
      setFocused(false);
    }
  };
  const value: Toasts = {
    show: (toast) => {
      const id = next++;
      setToasts((current) => [...current, { ...toast, id }]);
      setOut(true);
      setArrivals((n) => n + 1);
      return () => close(id);
    },
  };
  createEffect(
    () => ({ running: out() && !expanded() && toasts().length > 0, arrival: arrivals() }),
    ({ running }) => {
      if (!running) return;
      const timer = setTimeout(() => setOut(false), toastMs);
      return () => clearTimeout(timer);
    },
  );
  const newestFirst = () => [...toasts()].reverse();

  return (
    <ToastContext value={value}>
      {props.children}
      <section class="fixed right-4 bottom-4 z-[1100]"
        aria-label="通知"
      >
        <Show
          when={out()}
          fallback={(
            <Show when={toasts().length > 0}>
              <button
                class={cn(
                  "relative",
                  "p-2 bg-base shadow-xl border border-main/30 rounded-full",
                  "text-lg/none text-main hover:text-link",
                )}
                type="button"
                aria-label={`通知があります (${toasts().length} 件)`}
                title="通知があります"
                onClick={() => {
                  setOut(true);
                  setArrivals((n) => n + 1);
                }}
              >
                <Icon icon={notificationIcon} />
                <span class="absolute -top-1 -right-1 min-w-4 h-4 px-1 bg-accent rounded-full text-[10px]/4 text-base"
                  data-testid="notification-badge"
                >
                  {toasts().length}
                </span>
              </button>
            </Show>
          )}
        >
          <ul class="grid data-[expanded]:flex data-[expanded]:flex-col-reverse gap-2"
            data-testid="toast-stack"
            data-expanded={expanded()}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
            onFocusIn={() => setFocused(true)}
            onFocusOut={(event: FocusEvent) => {
              const next = event.relatedTarget;
              if (!(next instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(next))) setFocused(false);
            }}
          >
            <For each={newestFirst()} keyed={(toast) => toast.id}>
              {(toast, index) => (
                <ToastItem toast={toast()} depth={index()} expanded={expanded()} onClose={() => close(toast().id)} />
              )}
            </For>
          </ul>
        </Show>
      </section>
    </ToastContext>
  );
};
