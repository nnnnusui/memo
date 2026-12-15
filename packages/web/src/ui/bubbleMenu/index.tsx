import { Popover } from "@/web/ui/popover";

import { Content } from "./Content";
import { Item } from "./Item";
import { Root } from "./Root";
import { Target } from "./Target";

export { useBubbleMenu, type BubbleSelection } from "./Root";

/**
 * A toolbar of actions on selected text, floating at the top right of the selection, like the share buttons of text
 * sites. Unlike a context menu, it needs no right click and holds only the actions on a selection. BubbleMenu.Target
 * makes an element one whose selected text opens it; BubbleMenu.Content is the toolbar, and BubbleMenu.Item an action
 * in it, given the selection. BubbleMenu.Arrow in the content points at the selection. Headless: the parts carry no style
 * but placement.
 * @example
 * ```tsx
 * <BubbleMenu>
 *   <Polymorphic as={[BubbleMenu.Target, "p"]}>{text}</Polymorphic>
 *   <BubbleMenu.Content aria-label="選択範囲の操作" class="rounded bg-base shadow">
 *     <BubbleMenu.Item aria-label="注釈を付ける" onApply={(selection) => annotate(selection.start, selection.end)}>
 *       <Icon icon="mdi:comment-plus-outline" />
 *     </BubbleMenu.Item>
 *   </BubbleMenu.Content>
 * </BubbleMenu>
 * ```
 */
export const BubbleMenu = Object.assign(Root, { Target, Content, Item, Arrow: Popover.Arrow });
