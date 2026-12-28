import { DurableObject } from "cloudflare:workers";

import type { Push } from "@/core/app/common/Topic";

import { userOf, type Env, type RealtimeRpc } from "./Env";

/** The session a connection was opened with, by its user, as the User DO is told of the connection. */
type Opened = { connection: string; user: string; session: string };

const openedKeys = ["connection", "user", "session"] as const;

/** The request that opens `connection` at its Realtime DO, with the session it belongs to, if any. */
export const connectRequest = (request: Request, connection: string, session: { user: string; id: string } | undefined): Request => {
  const url = new URL("http://realtime/");
  if (session) url.search = new URLSearchParams({ connection, user: session.user, session: session.id } satisfies Opened).toString();
  return new Request(url, request);
};

const openedOf = (request: Request): Opened | undefined => {
  const { searchParams } = new URL(request.url);
  const [connection, user, session] = openedKeys.map((key) => searchParams.get(key));
  return connection && user && session ? { connection, user, session } : undefined;
};

/**
 * Holds the WebSocket of one connection, and passes on to it what the Fanout DOs push. It keeps nothing else but whose
 * session opened it, so it can sleep between messages. The text `ping` is answered with `pong` without waking it,
 * and `ended` tells the client that the session ended.
 */
export class RealtimeDO extends DurableObject<Env> implements RealtimeRpc {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  override async fetch(request: Request): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    const opened = openedOf(request);
    this.ctx.acceptWebSocket(server);
    if (opened) {
      server.serializeAttachment(opened);
      // Told once the socket is held, so that a session that ends from here on closes it.
      if (!(await userOf(this.env, opened.user).connected(opened.connection, opened.session))) await this.end();
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async push(push: Push): Promise<boolean> {
    const open = this.ctx.getWebSockets().filter((socket) => socket.readyState === WebSocket.OPEN);
    for (const socket of open) socket.send(JSON.stringify(push));
    return open.length > 0;
  }

  async end(): Promise<void> {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      // The closing may reach the client seconds later, as it waits for the client's answer on its way.
      socket.send("ended");
      socket.close(4001, "session ended");
    }
  }

  override async webSocketClose(socket: WebSocket, code: number): Promise<void> {
    // 1005 and 1006 tell that no code was sent, and may not be sent back.
    socket.close(code === 1005 || code === 1006 ? 1000 : code);
    await this.tellClosed(socket);
  }

  override async webSocketError(socket: WebSocket): Promise<void> {
    await this.tellClosed(socket);
  }

  private async tellClosed(socket: WebSocket): Promise<void> {
    const opened = socket.deserializeAttachment() as Opened | null;
    if (opened) await userOf(this.env, opened.user).disconnected(opened.connection);
  }
}
