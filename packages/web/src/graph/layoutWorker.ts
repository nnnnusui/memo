import { Layout, type LayoutRequest } from "./Layout";

/** The entry point of a worker, which answers each request in order. */
self.onmessage = ({ data }: MessageEvent<string>) => self.postMessage(Layout.of(JSON.parse(data) as LayoutRequest));
