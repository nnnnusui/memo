import type { BlockAt } from "@/web/notes/Nesting";
import type { TextChunkId } from "@/core/domain/id";

import { DomText } from "../editable/domText";
import { createKeptCaret } from "../undo/createKeptCaret";
import { blockAttribute, chunkAttribute, showPlace } from "../undo/showPlace";

/** A section that is new on the page draws what is in it only some frames later. */
const longest = 30;

/** In frames. What had the focus may be drawn again right after it got that. */
const settled = 3;

const holdsFocus = (root: HTMLElement): boolean => {
  const active = document.activeElement;
  return active !== null && active !== document.body && active !== root && !(active instanceof HTMLButtonElement && active.disabled);
};

/** The button of a toolbar that has the focus, found by its names, as the toolbar of a block is drawn again with it. */
const buttonInFocus = (): (() => HTMLElement | null) => {
  const active = document.activeElement;
  const [button, toolbars] = [active?.getAttribute("aria-label"), active?.closest("[data-popover]")?.getAttribute("aria-label")];
  if (!button || !toolbars) return () => null;
  return () => document.querySelector(`[data-popover][aria-label="${toolbars}"]:not([data-outer]) button[aria-label="${button}"]:not(:disabled)`);
};

const blockIn = (root: HTMLElement, at: BlockAt) => root.querySelector<HTMLElement>(`[${blockAttribute}="${at.block}"]`);

const textOfBlock = (root: HTMLElement, at: BlockAt) =>
  blockIn(root, at)?.getAttribute(chunkAttribute) as TextChunkId | null | undefined;

/** Calls `step` once a frame until it has found the focus in its place for some. */
const settle = (root: HTMLElement, step: () => boolean) => {
  let [frames, still] = [0, 0];
  const next = () => {
    if (!root.isConnected) return;
    still = step() ? still + 1 : 0;
    frames += 1;
    if (frames < longest && still < settled) requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
};

const showBlock = (root: HTMLElement, at: BlockAt) => {
  const text = textOfBlock(root, at);
  showPlace(root, text ? { kind: "text", chunk: text, offset: undefined } : { kind: "block", block: at.block });
};

/** Has the block get the focus once it is drawn at its new place. */
export const focusMoved = (root: HTMLElement, at: BlockAt) => settle(root, () => {
  if (blockIn(root, at)?.contains(document.activeElement)) return true;
  showBlock(root, at);
  return false;
});

/**
 * Notes what has the focus before the block `at` in `root` moves. Returns what has that get it again once the block is
 * drawn anew, which takes it away: the button, or the text with its caret, or else the block.
 */
export const keepFocus = (root: HTMLElement, at: BlockAt): (() => void) => {
  const active = document.activeElement;
  const caret = createKeptCaret();
  caret.keep();
  const chunk = active?.closest(`[${chunkAttribute}]`)?.getAttribute(chunkAttribute) as TextChunkId | null | undefined;
  const offset = active instanceof HTMLElement && active.isContentEditable ? DomText.selectionOf(active)?.focus : undefined;
  const button = buttonInFocus();
  const isButton = button() !== null;

  return () => settle(root, () => {
    const own = isButton ? button() : null;
    if (own && document.activeElement !== own) {
      own.focus();
      return true;
    }
    if (holdsFocus(root) || caret.restore()) return true;
    if (chunk) showPlace(root, { kind: "text", chunk, offset });
    else showBlock(root, at);
    return false;
  });
};
