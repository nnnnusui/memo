import { DurableObject } from "cloudflare:workers";

import type { Push } from "@/core/app/common/Topic";

import type { Env, RealtimeRpc } from "./Env";

/**
 * Holds the WebSocket of one connection, and passes on to it what the Fanout DOs push. It keeps nothing else, so it can
 * sleep between messages. The text `ping` is answered with `pong` without waking it.
 */
export class RealtimeDO extends DurableObject<Env> implements RealtimeRpc {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  override async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async push(push: Push): Promise<boolean> {
    const open = this.ctx.getWebSockets().filter((socket) => socket.readyState === WebSocket.OPEN);
    for (const socket of open) socket.send(JSON.stringify(push));
    return open.length > 0;
  }

  override async webSocketClose(socket: WebSocket, code: number): Promise<void> {
    // 1005 and 1006 tell that no code was sent, and may not be sent back.
    socket.close(code === 1005 || code === 1006 ? 1000 : code);
  }
}
