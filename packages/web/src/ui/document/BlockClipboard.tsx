import { createEffect } from "solid-js";

import type { BlockAt } from "@/web/notes/Nesting";

import { useFocusScope, useFocusTree } from "../focus";
import type { KeyBinding } from "../keyGuide";
import { blockAttribute } from "../undo/showPlace";
import { useBlockMoves } from "./BlockMoves";

/** Whether what the browser would cut is nothing, and what it would paste goes into the body or nowhere. */
const isBlockAtFocus = (): boolean =>
  !document.activeElement?.matches("input, textarea") && document.getSelection()?.isCollapsed !== false;

/** What the clipboard does by `BlockClipboard`, told by the keys that the browser has for it. */
export const useClipboardKeys = (at: () => BlockAt, enabled: () => boolean): readonly KeyBinding[] => {
  const moves = useBlockMoves();
  const isOwn = () => {
    const nearest = document.activeElement?.closest(`[${blockAttribute}]`);
    return enabled() && isBlockAtFocus() && (!nearest || nearest.getAttribute(blockAttribute) === at().block);
  };
  return [
    { trigger: "Ctrl+X", guide: () => (isOwn() && moves.moves(at()) ? "ブロックを切り取る" : undefined) },
    {
      trigger: "Ctrl+V",
      guide: () => (isOwn() && moves.isCut() && moves.takesPicked({ ...at(), after: at().block }) ? "切り取ったブロックを直後に移動" : undefined),
    },
  ];
};

/** In the `BlockToolbars` of the block `at`: cuts it while nothing is selected, and moves the block that was cut after it. */
export const BlockClipboard = (props: { at: BlockAt; enabled: boolean }) => {
  const moves = useBlockMoves();
  const scope = useFocusScope();
  const tree = useFocusTree();
  /** Rather than in a block that this holds. In a toolbar, no block is around the focus on the page. */
  const isNearest = () => {
    const nearest = document.activeElement?.closest(`[${blockAttribute}]`);
    return nearest ? nearest.getAttribute(blockAttribute) === props.at.block : scope !== null && tree.at(scope);
  };
  createEffect(() => props.enabled && scope !== null && tree.holds(scope), (held) => {
    if (!held) return undefined;
    const onCut = (event: ClipboardEvent) => {
      if (event.defaultPrevented || !isNearest() || !event.clipboardData || !isBlockAtFocus() || !moves.moves(props.at)) return;
      event.preventDefault();
      moves.cut(props.at, event.clipboardData);
    };
    const onPaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || !isNearest() || !event.clipboardData || document.activeElement?.matches("input, textarea")) return;
      if (moves.paste({ ...props.at, after: props.at.block }, event.clipboardData)) event.preventDefault();
    };
    // On the document, as a toolbar is not in its block on the page.
    document.addEventListener("cut", onCut);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("cut", onCut);
      document.removeEventListener("paste", onPaste);
    };
  });
  return null;
};
