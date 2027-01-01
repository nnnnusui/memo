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
  const textOfBlock = () => root.querySelector(`[${blockAttribute}="${at.block}"]`)?.getAttribute(chunkAttribute) as TextChunkId | null | undefined;

  return () => {
    let [frames, still] = [0, 0];
    const restore = () => {
      if (!root.isConnected) return;
      const own = isButton ? button() : null;
      if (own && document.activeElement !== own) own.focus();
      else if (!holdsFocus(root) && !caret.restore()) {
        const text = chunk ?? textOfBlock();
        showPlace(root, text ? { kind: "text", chunk: text, offset } : { kind: "block", block: at.block });
        still = 0;
      } else still += 1;
      frames += 1;
      if (frames < longest && still < settled) requestAnimationFrame(restore);
    };
    requestAnimationFrame(restore);
  };
};
