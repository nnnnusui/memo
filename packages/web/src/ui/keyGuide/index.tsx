import { createContext, createMemo, createSignal, onSettled, useContext, type ParentProps } from "solid-js";

import { askGuides, type Guide } from "./bindKeys";
import { keyTriggers, pointerTriggers } from "./triggers";

export { bindKeys, type KeyBinding } from "./bindKeys";

export type KeyGuide = {
  /** Whether Ctrl is down with no other key since but the one of Ctrl+. */
  ctrlDown: () => boolean;
  /** Whether Ctrl is held by itself for a moment. */
  ctrlHeld: () => boolean;
  /** Of what the keys do from where the focus is. */
  atFocus: () => readonly Guide[];
  /** Of what a press does where the pointer is. */
  atPointer: () => readonly Guide[];
};

export const KeyGuideContext = createContext<KeyGuide | null>(null);

/** `null` where no guides are collected. */
export const useKeyGuide = () => useContext(KeyGuideContext);

/** Long enough for a key pressed with Ctrl to come first. */
const holdMs = 400;

/** Calls `onChange` as Ctrl is held by itself, and as it is let go. Returns the release. */
const listenHold = (onChange: (held: boolean) => void): (() => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const release = () => {
    clearTimeout(timer);
    onChange(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.repeat && event.key === "Control") return;
    clearTimeout(timer);
    if (event.key === "Control") timer = setTimeout(() => onChange(true), holdMs);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === "Control") release();
  };
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);
  // The key let go in another window is not heard.
  window.addEventListener("blur", release);
  return () => {
    clearTimeout(timer);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keyup", onKeyUp, true);
    window.removeEventListener("blur", release);
  };
};

/** Calls `onChange` as Ctrl goes down, and as it is let go or another key than that of Ctrl+. follows. Returns the release. */
const listenDown = (onChange: (down: boolean) => void): (() => void) => {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Control") {
      if (!event.repeat && !event.isComposing) onChange(true);
    } else if (event.key !== ".") onChange(false);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === "Control") onChange(false);
  };
  const release = () => onChange(false);
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);
  // The key let go in another window is not heard.
  window.addEventListener("blur", release);
  return () => {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keyup", onKeyUp, true);
    window.removeEventListener("blur", release);
  };
};

const sameGuides = (a: readonly Guide[], b: readonly Guide[]) =>
  a.length === b.length && a.every(({ trigger, text }, index) => trigger === b[index]?.trigger && text === b[index].text);

/** Collects the guides of the page, at most once a frame as the focus, the selection and the pointer move. */
export const KeyGuideProvider = (p: ParentProps) => {
  const [ctrlDown, setCtrlDown] = createSignal(false);
  const [ctrlHeld, setCtrlHeld] = createSignal(false);
  /**
   * Where to ask from, anew for each move, as the conditions of the bindings may read more than signals. `undefined`
   * until the page runs in the browser.
   */
  const [from, setFrom] = createSignal<{ focus: Element; pointer: Element | undefined } | undefined>();

  onSettled(() => {
    let pointer: Element | undefined;
    let frame = 0;
    const move = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setFrom({
        focus: document.activeElement ?? document.body,
        pointer: pointer?.isConnected ? pointer : undefined,
      }));
    };
    const onPointerOver = ({ target }: PointerEvent) => {
      pointer = target instanceof Element ? target : undefined;
      move();
    };
    move();
    const releaseDown = listenDown((down) => setCtrlDown(down));
    const releaseHold = listenHold((held) => setCtrlHeld(held));
    document.addEventListener("focusin", move);
    document.addEventListener("focusout", move);
    document.addEventListener("selectionchange", move);
    document.addEventListener("pointerover", onPointerOver);
    return () => {
      cancelAnimationFrame(frame);
      releaseDown();
      releaseHold();
      document.removeEventListener("focusin", move);
      document.removeEventListener("focusout", move);
      document.removeEventListener("selectionchange", move);
      document.removeEventListener("pointerover", onPointerOver);
    };
  });

  const atFocus = createMemo((): readonly Guide[] => {
    const target = from()?.focus;
    return !target ? [] : keyTriggers.flatMap((trigger) => askGuides(target, trigger));
  }, { equals: sameGuides });
  const atPointer = createMemo((): readonly Guide[] => {
    const target = from()?.pointer;
    return !target ? [] : pointerTriggers.flatMap((trigger) => askGuides(target, trigger));
  }, { equals: sameGuides });

  return <KeyGuideContext value={{ ctrlDown, ctrlHeld, atFocus, atPointer }}>{p.children}</KeyGuideContext>;
};
