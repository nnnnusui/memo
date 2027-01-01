type Key = {
  /** Any of these, as `KeyboardEvent.key` has them. */
  keys: readonly string[];
  /** `either` for what is used with Ctrl maybe still held, from Ctrl+. or to see the key hints. */
  ctrl?: boolean | "either";
  /** Left out where the layout decides whether the key needs Shift. */
  shift?: boolean;
};

/** By how each is drawn, `/` between keys that do the same, in the order drawn. `null` for what only the browser acts on. */
const triggers = {
  "Ctrl+.": { keys: ["."], ctrl: true },
  "Ctrl+Enter": { keys: ["Enter"], ctrl: true, shift: false },
  "Tab": { keys: ["Tab"], shift: false },
  "Shift+Tab": { keys: ["Tab"], shift: true },
  "Esc": { keys: ["Escape"] },
  "→": { keys: ["ArrowRight"], ctrl: "either", shift: false },
  "←": { keys: ["ArrowLeft"], ctrl: "either", shift: false },
  "←→": { keys: ["ArrowLeft", "ArrowRight", "Home", "End"], ctrl: "either" },
  "↑↓": { keys: ["ArrowUp", "ArrowDown", "Home", "End"], ctrl: "either" },
  "Enter/Space": { keys: ["Enter", " "] },
  "Enter": { keys: ["Enter"], shift: false },
  "Backspace": { keys: ["Backspace"] },
  "Shift+←→": null,
  "クリック": null,
} as const satisfies Record<string, Key | null>;

export type Trigger = keyof typeof triggers;

/** Of the pointer, which is where these start; the others start at the focus. */
export const pointerTriggers: readonly Trigger[] = ["クリック"];

export const keyTriggers: readonly Trigger[] = (Object.keys(triggers) as Trigger[]).filter((each) => !pointerTriggers.includes(each));

export const matches = (trigger: Trigger, event: KeyboardEvent): boolean => {
  const wanted: Key | null = triggers[trigger];
  return wanted !== null
    && wanted.keys.includes(event.key)
    && (wanted.ctrl === "either" || event.ctrlKey === (wanted.ctrl ?? false))
    && !event.altKey
    && !event.metaKey
    && (wanted.shift === undefined || event.shiftKey === wanted.shift);
};
