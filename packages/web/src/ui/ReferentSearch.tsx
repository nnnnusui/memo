import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Show } from "solid-js";

import type { ReferentState } from "@/core/domain/referent/Referent";
import { Referents } from "@/web/notes/Referents";

/**
 * A search over `referents` by label and alias, starting from `initial`, such as the selected span: the referents it
 * finds, each with what `children` gives for it, such as the buttons that link to it. With nothing typed, it lists the
 * referents by label.
 */
export function ReferentSearch(props: {
  referents: readonly ReferentState[];
  initial?: string;
  label: string;
  children: (referent: ReferentState) => JSX.Element;
}) {
  const [text, setText] = createSignal(props.initial ?? "");
  const found = createMemo(() => Referents.search(props.referents, text()));
  return (
    <div class="flex flex-col gap-1">
      <input class="px-2 py-0.5 bg-base border border-dim/40 focus:border-link rounded outline-none text-sm"
        type="search"
        aria-label={props.label}
        placeholder="ラベルや別名で検索"
        value={text()}
        onInput={(event) => setText(event.currentTarget.value)}
      />
      <ul class="flex flex-col gap-1"
        aria-label={`${props.label}の結果`}
      >
        <For each={found()} fallback={<li class="text-sm text-dim">見つかりません</li>}>
          {(referent) => (
            <li class="flex flex-wrap items-center gap-2 text-sm">
              <span class="font-bold">{Referents.nameOf(referent)}</span>
              <Show when={Object.values(referent.aliases).length > 0}>
                <span class="text-dim">({Object.values(referent.aliases).join(", ")})</span>
              </Show>
              {props.children(referent)}
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}
