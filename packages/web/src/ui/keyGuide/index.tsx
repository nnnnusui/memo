import { createContext, createMemo, createSignal, onSettled, useContext, type ParentProps } from "solid-js";

import { askGuides, type Guide } from "./bindKeys";
import { keyTriggers, pointerTriggers } from "./triggers";

export { bindKeys } from "./bindKeys";

export type KeyGuide = {
  /** Whether the guides show. */
  shown: () => boolean;
  /** Of what the keys do from where the focus is. None while the guides do not show, as with `atPointer`. */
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

/** Collects the guides of the page while Ctrl is held. */
export const KeyGuideProvider = (p: ParentProps) => {
  const [shown, setShown] = createSignal(false);
  /** Counts what the conditions of the bindings may read besides signals. */
  const [moves, setMoves] = createSignal(0);
  const [pointed, setPointed] = createSignal<Element | undefined>();

  onSettled(() => {
    const move = () => setMoves((count) => count + 1);
    const onPointerOver = ({ target }: PointerEvent) => setPointed(() => (target instanceof Element ? target : undefined));
    const release = listenHold((held) => setShown(held));
    document.addEventListener("focusin", move);
    document.addEventListener("focusout", move);
    document.addEventListener("selectionchange", move);
    document.addEventListener("pointerover", onPointerOver);
    return () => {
      release();
      document.removeEventListener("focusin", move);
      document.removeEventListener("focusout", move);
      document.removeEventListener("selectionchange", move);
      document.removeEventListener("pointerover", onPointerOver);
    };
  });

  const atFocus = createMemo((): readonly Guide[] => {
    if (!shown()) return [];
    moves();
    const target = document.activeElement ?? document.body;
    return keyTriggers.flatMap((trigger) => askGuides(target, trigger));
  });
  const atPointer = createMemo((): readonly Guide[] => {
    const target = pointed();
    if (!shown() || !target) return [];
    moves();
    return pointerTriggers.flatMap((trigger) => askGuides(target, trigger));
  });

  return <KeyGuideContext value={{ shown, atFocus, atPointer }}>{p.children}</KeyGuideContext>;
};
