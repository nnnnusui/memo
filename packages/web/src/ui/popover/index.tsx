import { Arrow } from "./Arrow";
import { Content } from "./Content";
import { Root } from "./Root";

export { usePopoverContext } from "./Root";
export type { PopoverAnchor } from "./Content";

/**
 * A panel next to an anchor element: Popover.Content renders while it is open, as a non-modal dialog placed below the
 * anchor (above when only that fits). Escape and a press outside close it. Popover.Arrow in the content points at the
 * anchor. Open state is uncontrolled unless `open` is given; `onOpenChange` tells every change asked for.
 *
 * Taken from legacity_util `shared-web` (`components/ui/Popover`), without its Trigger and Close, and with an anchor
 * that need not be an element (`PopoverAnchor`), so that a menu can be placed next to a text selection.
 * @example
 * ```tsx
 * <Popover open={hovered()} onOpenChange={setHovered}>
 *   <span ref={setAnchor}>term</span>
 *   <Popover.Content anchor={anchor()} class="bg-base border">
 *     <Popover.Arrow class="bg-base" />
 *     The details.
 *   </Popover.Content>
 * </Popover>
 * ```
 */
export const Popover = Object.assign(Root, { Content, Arrow });
