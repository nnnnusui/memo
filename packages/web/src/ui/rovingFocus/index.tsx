import { Item } from "./Item";
import { Root } from "./Root";

/**
 * Unstyled but for its key hints, for which it has to be positioned: a group that is one stop of Tab. The root has the focus, and the arrow keys along `orientation`, Home and
 * End move which item is active, told by `data-active` while the root has the focus. Enter and Space click it.
 * @example
 *   <RovingFocus orientation="vertical" role="toolbar" aria-label="…">
 *     <RovingFocus.Item value="a" onClick={a}>Item A</RovingFocus.Item>
 *     <RovingFocus.Item value="b" as={[IconButton, ButtonMutation]} icon={addIcon} label="…" onApply={b} />
 *   </RovingFocus>
 */
export const RovingFocus = Object.assign(Root, { Item });
