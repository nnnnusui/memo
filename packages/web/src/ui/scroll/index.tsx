import { ComponentProps } from "solid-js";

import { createScroll } from "./createScroll";
import { RootFactory } from "./Root";
import { ThumbFactory } from "./Thumb";
import { TrackFactory } from "./Track";
import { ViewportFactory } from "./Viewport";

export * from "./createApi";
export * from "./createScroll";
export * from "./context";

type Props = ComponentProps<ReturnType<typeof RootFactory>>;
/** A root with a state of its own: every `<Scroll>` scrolls apart from the others. */
const Default = (p: Props) => {
  const Scroll = createScroll();
  return <Scroll {...p} />;
};

/**
 * A scroll with its own scrollbar (see `createScroll`); its parts take the state of the `<Scroll>` they are in.
 */
export const Scroll = Object.assign(Default, {
  Viewport: ViewportFactory(),
  Track: TrackFactory(),
  Thumb: ThumbFactory(),
});
