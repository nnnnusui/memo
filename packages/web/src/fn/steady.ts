import { createEffect, createSignal, onCleanup, type Accessor } from "solid-js";

/** In milliseconds: `delay` before the switch turns on, and `minimum` that it then stays on. */
export type SteadyTiming = { delay: number; minimum: number };

/**
 * Follows `update` without flickering: a brief input never shows, and what shows does not blink. `set` is called with
 * each change.
 * @example
 *   const indicator = steadySwitch((on) => (element.hidden = !on), { delay: 300, minimum: 600 });
 *   indicator.update(true); // turns on 300 ms later, unless updated to false before
 */
export const steadySwitch = (set: (on: boolean) => void, timing: SteadyTiming, now: () => number = Date.now) => {
  let on = false;
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const turn = (next: boolean) => {
    timer = undefined;
    on = next;
    since = now();
    set(next);
  };
  return {
    update: (wanted: boolean) => {
      clear();
      if (wanted === on) return;
      if (wanted) timer = setTimeout(() => turn(true), timing.delay);
      else {
        const left = timing.minimum - (now() - since);
        if (left > 0) timer = setTimeout(() => turn(false), left);
        else turn(false);
      }
    },
    dispose: clear,
  };
};

export const createSteady = (when: Accessor<boolean>, timing: SteadyTiming): Accessor<boolean> => {
  const [on, setOn] = createSignal(false);
  const steady = steadySwitch(setOn, timing);
  createEffect(when, (wanted) => steady.update(wanted));
  onCleanup(steady.dispose);
  return on;
};
