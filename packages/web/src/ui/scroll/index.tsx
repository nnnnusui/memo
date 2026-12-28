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
const Default = (p: Props) => {
  const Scroll = createScroll();
  return <Scroll {...p} />;
};

export const Scroll = Object.assign(Default, {
  Viewport: ViewportFactory(),
  Track: TrackFactory(),
  Thumb: ThumbFactory(),
});
