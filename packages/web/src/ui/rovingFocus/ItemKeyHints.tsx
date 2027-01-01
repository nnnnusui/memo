import { For } from "solid-js";

import { StyleKeyHint } from "@/web/ui/style/StyleKeyHint";

export type ItemKeyHint = { key: "←" | "→"; item: HTMLElement };

/** Each over the item that its key leads to. */
export const ItemKeyHints = (p: { hints: readonly ItemKeyHint[] }) => (
  <For each={p.hints} keyed={({ key }) => key}>
    {(hint) => (
      <StyleKeyHint
        // The tail is at the middle of the item.
        style={{
          left: `${hint().item.offsetLeft + hint().item.offsetWidth / 2 - 14}px`,
          bottom: `calc(100% - ${hint().item.offsetTop + 4}px)`,
        }}
        aria-hidden="true"
        data-testid="item-key-hint"
      >
        {hint().key}
      </StyleKeyHint>
    )}
  </For>
);
