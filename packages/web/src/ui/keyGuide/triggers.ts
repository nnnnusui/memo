type Key = {
  /** Any of these, as `KeyboardEvent.key` has them. */
  keys: readonly string[];
  /** `either` for what is used with Ctrl maybe still held, from Ctrl+. or to see the key hints. */
  ctrl?: boolean | "either";
  /** Left out where the layout decides whether the key needs Shift. */
  shift?: boolean;
  /** Whether a Mac has Cmd in place of Ctrl for it. */
  command?: boolean;
  /** What does the same but is not drawn. */
  or?: Key;
};

/** By how each is drawn, `/` between keys that do the same, in the order drawn. `null` for what only the browser acts on. */
const triggers = {
  "Ctrl+.": { keys: ["."], ctrl: true },
  "Ctrl+Enter": { keys: ["Enter"], ctrl: true, shift: false },
  "Ctrl+Z": { keys: ["z", "Z"], ctrl: true, shift: false, command: true },
  "Ctrl+Shift+Z": {
    keys: ["z", "Z"], ctrl: true, shift: true, command: true,
    or: { keys: ["y", "Y"], ctrl: true, shift: false, command: true },
  },
  "Ctrl+X": { keys: ["x", "X"], ctrl: true, shift: false, command: true },
  "Ctrl+V": { keys: ["v", "V"], ctrl: true, shift: false, command: true },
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
  "ドラッグ": null,
} as const satisfies Record<string, Key | null>;

export type Trigger = keyof typeof triggers;

/** Of the pointer, which is where these start; the others start at the focus. */
export const pointerTriggers: readonly Trigger[] = ["クリック", "ドラッグ"];

export const keyTriggers: readonly Trigger[] = (Object.keys(triggers) as Trigger[]).filter((each) => !pointerTriggers.includes(each));

const isMac = () => /Mac|iP/.test(navigator.platform);

/** As the keyboard of the user has it. */
export const drawn = (trigger: Trigger, mac = isMac()): string => {
  const key: Key | null = triggers[trigger];
  return mac && key?.command ? trigger.replace("Ctrl", "⌘") : trigger;
};

const pressed = (wanted: Key, event: KeyboardEvent, mac: boolean): boolean => {
  const [held, other] = wanted.command && mac ? [event.metaKey, event.ctrlKey] : [event.ctrlKey, event.metaKey];
  return (wanted.keys.includes(event.key)
    && (wanted.ctrl === "either" || held === (wanted.ctrl ?? false))
    && !event.altKey
    && !other
    && (wanted.shift === undefined || event.shiftKey === wanted.shift))
    || (wanted.or !== undefined && pressed(wanted.or, event, mac));
};

export const matches = (trigger: Trigger, event: KeyboardEvent, mac = isMac()): boolean => {
  const wanted: Key | null = triggers[trigger];
  return wanted !== null && pressed(wanted, event, mac);
};
