import { Context } from "solid-js";

import { ScrollContext } from "./context";
import { createApi, CreateApiResult } from "./createApi";
import { RootFactory } from "./Root";
import { ThumbFactory } from "./Thumb";
import { TrackFactory } from "./Track";
import { ViewportFactory } from "./Viewport";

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
