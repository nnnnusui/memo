import { Popover } from "@/web/ui/popover";

import { Content } from "./Content";
import { Item } from "./Item";
import { Root } from "./Root";
import { Target } from "./Target";

export { useBubbleMenu, type BubbleSelection } from "./Root";

/**
 * Headless: the parts carry no style but placement.
 * @example
 *   <BubbleMenu>
 *     <Polymorphic as={[BubbleMenu.Target, "p"]}>{text}</Polymorphic>
 *     <BubbleMenu.Content aria-label="選択範囲の操作" class="rounded bg-base shadow">
 *       <BubbleMenu.Item value="annotate" aria-label="注釈を付ける" onApply={(selection) => annotate(selection.start, selection.end)}>
 *         <Icon icon="mdi:comment-plus-outline" />
 *       </BubbleMenu.Item>
 *     </BubbleMenu.Content>
 *   </BubbleMenu>
 */
export const BubbleMenu = Object.assign(Root, { Target, Content, Item, Arrow: Popover.Arrow });
