import { syncLogger } from "@/web/logger";

/** The part of a `WebSocket` used here. */
export type Socket = {
  send: (data: string) => void;
  close: () => void;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
};

/** A spec stands in for this. */
export type Network = {
  fetch: (path: string, init?: RequestInit) => Promise<Response>;
  open: (path: string) => Socket;
};

/** `base` is where the page reaches `@/worker`. */
export const browserNetwork = (base: string): Network => ({
  fetch: (path, init) => fetch(`${base}${path}`, init),
  open: (path) => {
    const url = new URL(`${base}${path}`, window.location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return new WebSocket(url) as Socket;
  },
});

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** In milliseconds. */
export const retryDelay = (failures: number): number => Math.min(250 * 2 ** (failures - 1), 10_000);

/** Sends the request again while the server cannot be reached or fails. */
export const reach = async (network: Network, path: string, init?: RequestInit): Promise<Response> => {
  for (let failures = 1; ; failures++) {
    try {
      const response = await network.fetch(path, init);
      if (response.status < 500) return response;
      syncLogger.warn("The server answered {status} to {path}", { status: response.status, path });
    } catch (error) {
      syncLogger.warn("The server could not be reached: {error}", { error });
    }
    await wait(retryDelay(failures));
  }
};
