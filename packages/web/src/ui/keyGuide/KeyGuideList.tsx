import { For, Show } from "solid-js";

import { cn } from "@/web/fn/cn";

import { useKeyGuide } from ".";
import type { Guide } from "./bindKeys";
import { drawn } from "./triggers";

const Guides = (p: { guides: readonly Guide[] }) => (
  <Show when={p.guides.length > 0}>
    <ul class="col-span-full grid grid-cols-subgrid gap-y-1">
      {/* The same guide keeps its elements, as the guides are collected anew on every move of the caret. */}
      <For each={p.guides} keyed={({ trigger, text }) => `${trigger} ${text}`}>
        {(guide) => (
          <li class="col-span-full grid items-center grid-cols-subgrid">
            <span class="flex justify-end gap-0.5 whitespace-nowrap">
              <For each={drawn(guide().trigger).split(/\+|(?=\/)|(?<=\/)/)}>
                {(key) => (key === "/" ? "/" : (
                  <kbd class={cn(
                    "min-w-5",
                    "px-1 border border-b-2 border-main/30 rounded",
                    "text-center text-[0.6875rem]/4 font-mono text-main",
                  )}>
                    {key}
                  </kbd>
                ))}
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
        <section
          class={cn(
            "pointer-events-none",
            "p-3 bg-base border border-dim/40 rounded-lg",
            "grid grid-cols-[auto_auto] gap-x-2 gap-y-1",
            "text-xs text-dim",
            p.class,
          )}
          aria-label="操作ガイド"
        >
          <Guides guides={found().atFocus()} />
          <Guides guides={found().atPointer()} />
        </section>
      )}
    </Show>
  );
};
