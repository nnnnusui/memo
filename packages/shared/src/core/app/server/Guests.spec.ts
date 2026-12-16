import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";

import { createGuestRegistry } from "./Guests";

describe("createGuestRegistry", () => {
  it("issues a new guest for a missing or unknown token, and the same guest for a known one", () => {
    const guests = createGuestRegistry();
    const first = guests.resume(undefined);
    expect(first.actor.kind).toBe("anonymous");
    expect(guests.resume(first.token)).toEqual(first);
    const other = guests.resume("forged");
    expect(other.token).not.toBe("forged");
    expect(Actor.same(other.actor, first.actor)).toBe(false);
  });

  it("does not take a guest's ID as its token", () => {
    const guests = createGuestRegistry();
    const first = guests.resume(undefined);
    const id = first.actor.kind === "anonymous" ? first.actor.id : "";
    expect(Actor.same(guests.resume(id).actor, first.actor)).toBe(false);
  });
});
