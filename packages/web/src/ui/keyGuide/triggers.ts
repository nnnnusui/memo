type Key = {
  /** As `KeyboardEvent.key` has it. */
  key: string;
  ctrl?: boolean;
  /** Left out where the layout decides whether the key needs Shift. */
  shift?: boolean;
};

/** By how each is drawn, in the order drawn. `null` for what only the browser acts on. */
const triggers = {
  "Ctrl+.": { key: ".", ctrl: true },
  "Tab": { key: "Tab", shift: false },
  "Shift+Tab": { key: "Tab", shift: true },
  "Esc": { key: "Escape" },
  "Enter": { key: "Enter", shift: false },
  "Backspace": { key: "Backspace" },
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
    && event.key === wanted.key
    && event.ctrlKey === (wanted.ctrl ?? false)
    && !event.altKey
    && !event.metaKey
    && (wanted.shift === undefined || event.shiftKey === wanted.shift);
};
