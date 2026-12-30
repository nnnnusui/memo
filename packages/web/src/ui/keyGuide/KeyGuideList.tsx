import { For, Show } from "solid-js";

import { cn } from "@/web/fn/cn";
import popIn from "@/web/ui/popIn.module.css";

import { useKeyGuide } from ".";
import type { Guide } from "./bindKeys";

const Guides = (p: { guides: readonly Guide[] }) => (
  <Show when={p.guides.length > 0}>
    <ul class="flex flex-col gap-1">
      <For each={p.guides}>
        {({ trigger, text }) => (
          <li class="flex items-center gap-2">
            <span class="w-20 flex justify-end gap-0.5">
              <For each={trigger.split("+")}>
                {(key) => (
                  <kbd class={cn(
                    "min-w-5",
                    "px-1 border border-b-2 border-main/30 rounded",
                    "text-center text-[0.6875rem]/4 font-mono text-main",
                  )}>
                    {key}
                  </kbd>
                )}
              </For>
            </span>
            {text}
          </li>
        )}
      </For>
    </ul>
  </Show>
);

/** Shown while Ctrl is held. The pointer passes through it, so that what is under it is still what is pointed at. */
export const KeyGuideList = (p: { class?: string }) => {
  const guide = useKeyGuide();
  return (
    <Show when={guide?.shown() ? guide : undefined}>
      {(shown) => (
        <section
          class={cn(
            popIn.popIn,
            "pointer-events-none",
            "p-3 bg-base shadow-xl border border-main/30 rounded-lg",
            "flex flex-col gap-1",
            "text-xs text-main",
            p.class,
          )}
          aria-label="操作ガイド"
        >
          <Guides guides={shown().atFocus()} />
          <Guides guides={shown().atPointer()} />
        </section>
      )}
    </Show>
  );
};
