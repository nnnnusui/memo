import { createEffect, createMemo, createSignal, type Accessor } from "solid-js";

import { onNextFrame } from "./onNextFrame";

/**
 * The first of `list`, `step` more on each frame, so that drawing a long list does not keep the page from answering.
 * What a list grows by once it is all there comes the same way.
 */
export const createGrowing = <T>(list: Accessor<readonly T[]>, step: number): Accessor<readonly T[]> => {
  const [count, setCount] = createSignal(step);
  createEffect(
    () => (count() < list().length ? count() : undefined),
    (shown) => (shown === undefined ? undefined : onNextFrame(() => setCount(shown + step))),
  );
  return createMemo(() => list().slice(0, count()));
};
