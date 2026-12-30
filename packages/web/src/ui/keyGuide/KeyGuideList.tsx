import { For, Show } from "solid-js";

import { cn } from "@/web/fn/cn";

import { useKeyGuide } from ".";
import type { Guide } from "./bindKeys";

const Guides = (p: { guides: readonly Guide[] }) => (
  <Show when={p.guides.length > 0}>
    <ul class="flex flex-col gap-1">
      {/* The same guide keeps its elements, as the guides are collected anew on every move of the caret. */}
      <For each={p.guides} keyed={({ trigger, text }) => `${trigger} ${text}`}>
        {(guide) => (
          <li class="flex items-center gap-2">
            <span class="w-20 flex justify-end gap-0.5">
              <For each={guide().trigger.split(/\+|(?=\/)|(?<=\/)/)}>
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
            {guide().text}
          </li>
        )}
      </For>
    </ul>
  </Show>
);

/** The pointer passes through it, so that what is under it can still be pointed at and pressed. */
export const KeyGuideList = (p: { class?: string }) => {
  const guide = useKeyGuide();
  return (
    <Show when={guide}>
      {(found) => (
        <section class={cn("pointer-events-none p-3 bg-base border border-dim/40 rounded-lg flex flex-col gap-1 text-xs text-dim", p.class)}
          aria-label="操作ガイド"
        >
          <Guides guides={found().atFocus()} />
          <Guides guides={found().atPointer()} />
        </section>
      )}
    </Show>
  );
};
