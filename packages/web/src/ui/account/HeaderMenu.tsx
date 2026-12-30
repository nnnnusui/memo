import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";

import { IconButton } from "../IconButton";
import { iconButtonClass } from "../iconButtonClass";
import { Popover } from "../popover";

/** `label` names the button and the popover. The button shows `icon`, or `button` without one. */
export function HeaderMenu(props: { label: string; icon?: string; button?: JSX.Element; children: (close: () => void) => JSX.Element }) {
  const [opened, setOpened] = createSignal(false);
  const [anchor, setAnchor] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  return (
    <Popover open={opened()} onOpenChange={setOpened}>
      <Show when={props.icon}
        fallback={(
          <button class="max-w-60 px-2 py-0.5 border border-dim/40 rounded truncate text-sm text-dim hover:text-main"
            ref={(element) => setAnchor(() => element)}
            type="button"
            aria-label={props.label}
            aria-haspopup="dialog"
            aria-expanded={opened() ? "true" : "false"}
            onClick={() => setOpened(!opened())}
          >
            {props.button}
          </button>
        )}
      >
        {(icon) => (
          <IconButton class={iconButtonClass}
            as="button"
            ref={(element: HTMLElement) => setAnchor(() => element)}
            type="button"
            icon={icon()}
            label={props.label}
            aria-haspopup="dialog"
            aria-expanded={opened() ? "true" : "false"}
            onClick={() => setOpened(!opened())}
          />
        )}
      </Show>
      <Popover.Content class="bg-base shadow-lg shadow-black/50 border border-main/30 rounded-lg text-main"
        anchor={anchor()}
        gap={4}
        aria-label={props.label}
      >
        <div class="max-w-[90vw] max-h-[80vh] p-3 overflow-y-auto">{props.children(() => setOpened(false))}</div>
      </Popover.Content>
    </Popover>
  );
}
