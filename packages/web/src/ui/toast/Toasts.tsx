import type { JSX } from "@solidjs/web";
import { createContext, createEffect, createSignal, For, Show, useContext, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { Icon } from "@/web/ui/icon";
import { notificationIcon } from "@/web/ui/icon/names";

/** How long the toasts stay out, once the last arrives or they are left, before they are put away behind the icon. */
const toastMs = 8000;

/** How many toasts show in the stack, the newest in front, the others behind it to the left, until it is expanded. */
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
 * One toast of the stack, `depth` behind the newest: a toast behind is drawn further left, at its own size, and one
 * deeper than `stackDepth` is not drawn, until the stack is expanded.
 */
const ToastItem = (props: { toast: Shown; depth: number; expanded: boolean; onClose: () => void }) => {
  const style = () => {
    if (props.expanded) return {};
    return {
      transform: `translateX(${-props.depth * 12}px)`,
      "z-index": `${stackDepth - props.depth}`,
    };
  };
  return (
    <li
      class={cn(
        "data-[stacked]:[grid-area:1/1]",
        "data-[hidden]:invisible data-[stacked]:self-end w-80",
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
 * panes share one screen: a notice icon, always in front, with a badge of their count, and the toasts to its left,
 * which the icon brings out and puts away. They are stacked, the newest in front, and spread into a list while the
 * focus is in them, as after a click on them; hovering them only holds them out. They stay out for one period,
 * `toastMs`, from when the last arrives, when the icon brings them out, or when they are left, and are then put away.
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
  const close = (id: number) => {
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
  const newestFirst = () => [...toasts()].reverse();
  const count = () => toasts().length;

  return (
    <ToastContext value={value}>
      {props.children}
      <section class="fixed right-4 bottom-4 z-[1100] flex items-end gap-2"
        aria-label="通知"
      >
        <Show when={out() && count() > 0}>
          <ul class="outline-none grid data-[expanded]:flex data-[expanded]:flex-col-reverse gap-2"
            tabindex="0"
            data-testid="toast-stack"
            data-expanded={expanded()}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
            onFocusIn={() => setExpanded(true)}
            onFocusOut={(event: FocusEvent) => {
              const to = event.relatedTarget;
              if (!(to instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(to))) setExpanded(false);
            }}
          >
            <For each={newestFirst()} keyed={(toast) => toast.id}>
              {(toast, index) => (
                <ToastItem toast={toast()} depth={index()} expanded={expanded()} onClose={() => close(toast().id)} />
              )}
            </For>
          </ul>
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
