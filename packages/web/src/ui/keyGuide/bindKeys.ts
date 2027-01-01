import { matches, type Trigger } from "./triggers";

export type KeyBinding = {
  trigger: Trigger;
  /** What it does now, in a few words. `undefined` while it does nothing, and the key goes on past it. */
  guide: () => string | undefined;
  /** The keys of the trigger that it acts on. Every one when left out. */
  keys?: readonly string[];
  /** Whether the key, while it does nothing, goes no further either, such as where a binding around would act on it. */
  blocks?: () => boolean;
  /** Left out for what the browser does by itself. */
  run?: (event: KeyboardEvent) => void;
};

export type Guide = { trigger: Trigger; text: string };

const askEventName = "ask-key-guide";

/** Goes the way that the key would. */
class AskEvent extends Event {
  readonly found: Guide[] = [];
  constructor(readonly trigger: Trigger) {
    super(askEventName, { bubbles: true, cancelable: true });
  }
}

/** What `trigger` would do at `target`, by the bindings it would reach. Reads what their `guide` reads, and runs none. */
export const askGuides = (target: EventTarget, trigger: Trigger): Guide[] => {
  const event = new AskEvent(trigger);
  target.dispatchEvent(event);
  return event.found;
};

/**
 * Has `target` act on keys and tell of it when asked, under the same conditions. A binding with `run` stops the key, and
 * so hides the guides of the same key further on its way. Returns the release.
 * @example
 *   bindKeys(menu, [{ trigger: "Esc", guide: () => (open() ? "閉じる" : undefined), run: close }]);
 */
export const bindKeys = (target: EventTarget, bindings: readonly KeyBinding[], { capture = false } = {}): (() => void) => {
  const stop = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const onKeyDown = (event: Event) => {
    if (!(event instanceof KeyboardEvent) || event.isComposing) return;
    const binding = bindings.find(({ trigger, guide, keys, run, blocks }) =>
      run && matches(trigger, event) && (keys?.includes(event.key) ?? true) && (guide() !== undefined || blocks?.()));
    if (!binding) return;
    stop(event);
    if (binding.guide() !== undefined) binding.run?.(event);
  };
  const onAsk = (event: Event) => {
    if (!(event instanceof AskEvent)) return;
    for (const { trigger, guide, run, blocks } of bindings) {
      if (trigger !== event.trigger) continue;
      const text = guide();
      if (text === undefined) {
        if (run && blocks?.()) return stop(event);
        continue;
      }
      event.found.push({ trigger, text });
      if (run) return stop(event);
    }
  };
  target.addEventListener("keydown", onKeyDown, capture);
  target.addEventListener(askEventName, onAsk, capture);
  return () => {
    target.removeEventListener("keydown", onKeyDown, capture);
    target.removeEventListener(askEventName, onAsk, capture);
  };
};
