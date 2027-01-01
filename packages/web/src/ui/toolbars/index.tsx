import { Bar } from "./Bar";
import { Root } from "./Root";

export { useArrowToBar } from "./Bar";

/**
 * Toolbars placed apart around one anchor, in a Popover. They are one popover and one stop of Tab: the up and down arrow
 * keys go from one to the next, and the left and right ones along its items, which are each a `RovingFocus.Item`.
 * @example
 *   <Popover open={open()}>
 *     <Toolbars anchor={anchor()} aria-label="操作" takeFocus={false}>
 *       <Toolbars.Bar place={placeAboveStart} aria-label="上">…</Toolbars.Bar>
 *       <Toolbars.Bar place={placeBelowStart} aria-label="下">…</Toolbars.Bar>
 *     </Toolbars>
 *   </Popover>
 */
export const Toolbars = Object.assign(Root, { Bar });
