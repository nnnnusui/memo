import type { JSX } from "@solidjs/web";
import { createContext, createSignal, For, onCleanup, useContext, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";

/** How long a toast stays, unless it is hovered. */
const toastMs = 8000;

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

/** One toast, which closes by its button, or by itself after `toastMs` unless the pointer is over it. */
const ToastItem = (props: { toast: Shown; onClose: () => void }) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const start = () => {
    clearTimeout(timer);
    timer = setTimeout(() => props.onClose(), toastMs);
  };
  start();
  onCleanup(() => clearTimeout(timer));
  return (
    <li
      class={cn(
        "w-80",
        "p-3 bg-base shadow-xl border border-accent/60 rounded motion-safe:animate-pop-in",
        "flex flex-col gap-1",
        "text-sm text-main",
      )}
      role="status"
      onPointerEnter={() => clearTimeout(timer)}
      onPointerLeave={start}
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
 * Gives the components below the toasts of the page, shown at the bottom right of the screen, newest last, outside
 * any pane, as the panes share one screen.
 */
export const ToastProvider = (props: ParentProps) => {
  const [toasts, setToasts] = createSignal<readonly Shown[]>([]);
  let next = 0;
  const close = (id: number) => setToasts((current) => current.filter((toast) => toast.id !== id));
  const value: Toasts = {
    show: (toast) => {
      const id = next++;
      setToasts((current) => [...current, { ...toast, id }]);
      return () => close(id);
    },
  };
  return (
    <ToastContext value={value}>
      {props.children}
      <section class="fixed right-4 bottom-4 z-[1100]"
        aria-label="通知"
      >
        <ul class="flex flex-col gap-2">
          <For each={toasts()} keyed={(toast) => toast.id}>
            {(toast) => <ToastItem toast={toast()} onClose={() => close(toast().id)} />}
          </For>
        </ul>
      </section>
    </ToastContext>
  );
};
