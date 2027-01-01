export type Point = { x: number; y: number };

/** In pixels, until which a press is a click rather than a drag. */
const threshold = 4;

const pointOf = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });

export type DragHooks = { onMove: (point: Point) => void; onDrop: (point: Point) => void; onCancel: () => void };

/**
 * Has a press on `element` that moves become a drag, and no click then. Returns the release, which cancels one.
 * `onStart` gives what is told of the drag, and gets what ends it with none of that told.
 */
export const bindPress = (element: HTMLElement, onStart: (cancel: () => void) => DragHooks): (() => void) => {
  let press: { id: number; from: Point; drag: DragHooks | undefined } | undefined;
  const preventSelection = (event: Event) => event.preventDefault();
  const release = () => {
    const ended = press;
    press = undefined;
    document.removeEventListener("selectstart", preventSelection);
    if (ended && element.hasPointerCapture(ended.id)) element.releasePointerCapture(ended.id);
    return ended?.drag;
  };
  const cancel = () => release()?.onCancel();
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary || press) return;
    press = { id: event.pointerId, from: pointOf(event), drag: undefined };
    element.setPointerCapture(event.pointerId);
    document.addEventListener("selectstart", preventSelection);
    // A grip in an item of a list around is not one of that item.
    event.stopPropagation();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (press?.id !== event.pointerId) return;
    const point = pointOf(event);
    if (!press.drag && Math.hypot(point.x - press.from.x, point.y - press.from.y) < threshold) return;
    press.drag ??= onStart(() => release());
    press.drag.onMove(point);
  };
  const onPointerUp = (event: PointerEvent) => {
    if (press?.id !== event.pointerId) return;
    const drag = release();
    if (!drag) return;
    const preventClick = (click: Event) => {
      click.preventDefault();
      click.stopImmediatePropagation();
    };
    element.addEventListener("click", preventClick, { capture: true, once: true });
    setTimeout(() => element.removeEventListener("click", preventClick, { capture: true }));
    drag.onDrop(pointOf(event));
  };
  const onPointerLost = (event: PointerEvent) => {
    if (press?.id === event.pointerId) cancel();
  };
  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("pointermove", onPointerMove);
  element.addEventListener("pointerup", onPointerUp);
  element.addEventListener("pointercancel", onPointerLost);
  element.addEventListener("lostpointercapture", onPointerLost);
  return () => {
    cancel();
    element.removeEventListener("pointerdown", onPointerDown);
    element.removeEventListener("pointermove", onPointerMove);
    element.removeEventListener("pointerup", onPointerUp);
    element.removeEventListener("pointercancel", onPointerLost);
    element.removeEventListener("lostpointercapture", onPointerLost);
  };
};
