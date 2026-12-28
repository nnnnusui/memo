import { Arrow } from "./Arrow";
import { Content } from "./Content";
import { Root } from "./Root";

export { usePopoverContext } from "./Root";
export type { Placer, PopoverAnchor } from "./Content";

/**
 * The anchor need not be an element (`PopoverAnchor`), so that a menu can be placed next to a text selection.
 * @example
 *   <Popover open={hovered()} onOpenChange={setHovered}>
 *     <span ref={setAnchor}>term</span>
 *     <Popover.Content anchor={anchor()} class="bg-base border">
 *       <Popover.Arrow class="bg-base" />
 *       The details.
 *     </Popover.Content>
 *   </Popover>
 */
export const Popover = Object.assign(Root, { Content, Arrow });
