import { Context } from "solid-js";

import { ScrollContext } from "./context";
import { createApi, CreateApiResult } from "./createApi";
import { RootFactory } from "./Root";
import { ThumbFactory } from "./Thumb";
import { TrackFactory } from "./Track";
import { ViewportFactory } from "./Viewport";

/**
 * A scroll with its own scrollbar, in parts: the root holds the state, `<Scroll.Viewport>` is what scrolls, and
 * `<Scroll.Track>` with `<Scroll.Thumb/>` in it is the bar.
 */
export const createScroll = () => {
  const api = createApi();
  const Context = ScrollContext as Context<CreateApiResult>;
  const Root = RootFactory({ api, Context });

  return Object.assign(Root, {
    api,
    Context,
    Viewport: ViewportFactory(),
    Track: TrackFactory(),
    Thumb: ThumbFactory(),
  });
};
