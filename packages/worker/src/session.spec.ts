import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";

import { Command } from "@/shared/core/es/runtime/Command";
import { uuidv7 } from "@/shared/fn/uuidv7";

import type { SessionSummary } from "./Env";
import { eventually, request, signIn, stubOf } from "./testing";

type Browser = Awaited<ReturnType<typeof signIn>>;

const statusOf = async (browser: Browser) => (await browser.request("/sessions")).status;

const sessionsOf = async (browser: Browser) =>
  await (await browser.request("/sessions")).json() as (SessionSummary & { current: boolean })[];

/** An open WebSocket of `browser`, and the code it was closed with. */
const connect = async (browser: Browser) => {
  const connection = crypto.randomUUID();
  const response = await browser.request(`/connect?connection=${connection}&user=${browser.user.id}`, { headers: { Upgrade: "websocket" } });
  const closed: number[] = [];
  response.webSocket!.accept();
  response.webSocket!.addEventListener("close", ({ code }) => void closed.push(code));
  return { closed, close: () => response.webSocket!.close() };
};

it("signs in, and sends commands as the user of the cookie", async () => {
  const browser = await signIn("Ann");
  expect(await (await browser.request("/session")).json()).toEqual({ user: browser.user, logins: ["google", "github", "development"] });
  expect(await (await request("/session")).json()).toEqual({ user: null, logins: ["google", "github", "development"] });

  const id = uuidv7();
  const answer = await browser.post("/command", { target: { kind: "workspace", id }, command: Command.create("create", { id, name: "W" }) });
  expect(await answer.json()).toMatchObject({ ok: true, events: [{ metadata: { actor: { kind: "user", id: browser.user.id } } }] });
  // The same user again, whose ID has the form that every topic needs.
  expect((await signIn("Ann")).user).toEqual(browser.user);
  expect((await signIn("Ben")).user.id).not.toBe(browser.user.id);
});

it("keeps the cookie from scripts and from other sites", async () => {
  const response = await request("/login/development", { method: "POST", body: JSON.stringify({ name: "Ann" }) });
  expect(response.headers.get("Set-Cookie")).toMatch(/^session=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+$/);
});

it("refuses a cookie with another secret, user or session", async () => {
  const { cookie } = await signIn("Ann");
  const other = await signIn("Ben");
  const [user, session, secret] = cookie.replace("session=", "").split(".");
  for (const changed of [
    [user, session, secret!.replace(/^./, (digit) => (digit === "0" ? "1" : "0"))],
    [other.user.id, session, secret],
    [user, crypto.randomUUID(), secret],
    [user, session],
    ["1", session, secret],
  ]) {
    expect((await request("/sessions", { headers: { Cookie: `session=${changed.join(".")}` } })).status).toBe(401);
  }
});

it("refuses a request of another site, and one that expects another user", async () => {
  const browser = await signIn("Ann");
  expect((await browser.post("/logout", {}, { Origin: "http://evil.test" })).status).toBe(403);
  const upgrade = { Upgrade: "websocket", Origin: "http://evil.test" };
  expect((await browser.request(`/connect?connection=${crypto.randomUUID()}&user=${browser.user.id}`, { headers: upgrade })).status).toBe(403);
  expect((await browser.request("/sessions", { headers: { "Expected-User": crypto.randomUUID() } })).status).toBe(401);
  expect((await browser.request(`/connect?connection=${crypto.randomUUID()}&user=${crypto.randomUUID()}`, { headers: { Upgrade: "websocket" } })).status).toBe(401);
  expect((await browser.request("/sessions", { headers: { "Expected-User": browser.user.id } })).status).toBe(200);
  expect((await browser.post("/logout", {}, { Origin: "http://memo.test" })).status).toBe(204);
});

it("signing out refuses the next request and closes the socket", async () => {
  const browser = await signIn("Cid");
  const socket = await connect(browser);
  const response = await browser.post("/logout", {});
  expect(response.headers.get("Set-Cookie")).toContain("Max-Age=0");
  expect(await statusOf(browser)).toBe(401);
  await eventually(async () => expect(socket.closed).toEqual([4001]));
});

it("ends a session from another device, and leaves the others", async () => {
  const [desk, phone, lost] = [await signIn("Dee", "Desk"), await signIn("Dee", "Phone"), await signIn("Dee", "Lost")];
  const sockets = { phone: await connect(phone), lost: await connect(lost) };
  const listed = await sessionsOf(desk);
  expect(listed.map(({ browser }) => browser).sort()).toEqual(["Desk", "Lost", "Phone"]);
  expect(listed.filter(({ current }) => current).map(({ browser }) => browser)).toEqual(["Desk"]);

  expect((await desk.post("/sessions/end", { sessions: listed.filter(({ browser }) => browser === "Lost").map(({ id }) => id) })).status).toBe(204);
  await eventually(async () => expect(sockets.lost.closed).toEqual([4001]));
  expect(sockets.phone.closed).toEqual([]);
  expect([await statusOf(desk), await statusOf(phone), await statusOf(lost)]).toEqual([200, 200, 401]);

  // Another user ends nothing by naming a session.
  const { id } = (await sessionsOf(desk)).find(({ current }) => current)!;
  await (await signIn("Eve")).post("/sessions/end", { sessions: [id] });
  expect(await statusOf(desk)).toBe(200);
});

it("ends the session a browser had when it signs in again", async () => {
  const browser = await signIn("Flo");
  await browser.post("/login/development", { name: "Flo" });
  expect(await statusOf(browser)).toBe(401);
});

it("ends a session a month after its last use, and forgets the connections that closed", async () => {
  const browser = await signIn("Gus");
  const user = stubOf("USER", browser.user.id);
  const closed = await connect(browser);
  closed.close();
  const connections = () => runInDurableObject(user, (_, { storage }) => [...storage.kv.list({ prefix: "connection/" })].length);
  await eventually(async () => expect(await connections()).toBe(0));

  const open = await connect(browser);
  const used = (days: number) => runInDurableObject(user, (_, { storage }) => {
    for (const [key, session] of storage.kv.list<{ used: number }>({ prefix: "session/" })) {
      storage.kv.put(key, { ...session, used: Date.now() - days * 24 * 60 * 60 * 1000 });
    }
  });
  await used(29);
  expect(await statusOf(browser)).toBe(200);
  // That was a use, so it is counted from today again.
  expect((await sessionsOf(browser))[0]!.used).toBeGreaterThan(Date.now() - 60_000);
  await used(31);
  expect(await statusOf(browser)).toBe(401);
  expect(await runDurableObjectAlarm(user)).toBe(true);
  await eventually(async () => expect(open.closed).toEqual([4001]));
});
