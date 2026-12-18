import { Accessor, createEffect, createStore, onCleanup } from "solid-js";

import { Size } from "@/web/type/Size";

/** The size of `element`, kept as it is resized; `setSize` is told of each new size too. */
export const createElementSize = (
  element: Accessor<HTMLElement | undefined>,
  options?: {
    setSize?: (size: Size) => void;
  },
) => {
  const [state, setState] = createStore<Size>({ width: 0, height: 0 });

  const updateSize = (ref: HTMLElement | undefined) => {
    if (!ref) return;
    if (!ref.isConnected) return;
    setState((state) => { state.width = ref.offsetWidth; });
    setState((state) => { state.height = ref.offsetHeight; });
    options?.setSize?.({ width: ref.offsetWidth, height: ref.offsetHeight });
  };
  const observer = new ResizeObserver((entries) => {
    entries.forEach((entry) => updateSize(entry.target as HTMLElement | undefined));
  });
  onCleanup(() => observer.disconnect());

  createEffect(element, (ref) => {
    if (!ref) return;
    updateSize(ref);
    observer.observe(ref);
    return () => observer.unobserve(ref);
  });

  return state;
};
