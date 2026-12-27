import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

import { Command } from "@/shared/core/es/runtime/Command";
import { uuidv7 } from "@/shared/fn/uuidv7";

import { eventually } from "./testing";

type Entry = { default: { fetch: (url: string, init?: RequestInit) => Promise<Response> } };

const request = (path: string, init?: RequestInit) => (exports as unknown as Entry).default.fetch(`http://memo.test${path}`, init);

const post = (body: unknown, user = "alice") =>
  request("/command", { method: "POST", headers: { "Development-User": user }, body: JSON.stringify(body) });

it("takes a command and answers a read, each as its actor", async () => {
  const id = uuidv7();
  const accepted = await post({ target: { kind: "workspace", id }, command: Command.create("create", { id, name: "Learning" }) });
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toMatchObject({ ok: true, events: [{ metadata: { actor: { kind: "user", id: "alice" } } }] });

  const get = (user: string) => request(`/streams/workspace/${id}`, { headers: { "Development-User": user } });
  await eventually(async () => expect((await get("alice")).status).toBe(200));
  expect(await (await get("alice")).json()).toMatchObject({ state: { name: "Learning" }, facts: { revision: 1 } });
  expect((await get("bob")).status).toBe(404);
});

it("refuses what is not a command to an aggregate it knows", async () => {
  const id = uuidv7();
  const command = Command.create("create", { id, name: "W" });
  expect((await request("/command", { method: "POST", body: "{" })).status).toBe(400);
  expect((await post({ target: { kind: "workspace", id } })).status).toBe(400);
  expect((await post({ target: { kind: "constructor", id }, command })).status).toBe(400);
  expect((await post({ target: { kind: "workspace", id: "1" }, command })).status).toBe(400);
  expect(await (await post({ target: { kind: "workspace", id }, command: { ...command, payload: { id, name: 1 } } })).json())
    .toMatchObject({ ok: false, error: { kind: "invalid" } });
  expect((await request(`/streams/constructor/${id}`)).status).toBe(404);
  expect((await request("/")).status).toBe(404);
});

it("knows a guest by their token, and shows it in no ID", async () => {
  type Session = { token: string; actor: { kind: string; id: string } };
  const signIn = async (body: object) =>
    (await (await request("/guest", { method: "POST", body: JSON.stringify(body) })).json()) as Session;
  const first = await signIn({});
  expect(first.actor).toEqual({ kind: "anonymous", id: expect.stringMatching(/^guest-[0-9a-f]{24}$/) });
  expect(await signIn({ token: first.token })).toEqual(first);
  expect((await signIn({ token: "guessed" })).actor.id).not.toBe(first.actor.id);

  const id = uuidv7();
  const answer = await request("/command", {
    method: "POST",
    headers: { "Guest-Token": first.token },
    body: JSON.stringify({ target: { kind: "workspace", id }, command: Command.create("create", { id, name: "W" }) }),
  });
  expect(await answer.json()).toMatchObject({ ok: false, error: { kind: "forbidden", reason: { kind: "needsSignIn" } } });
});
