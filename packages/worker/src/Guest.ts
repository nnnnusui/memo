import type { GuestSession } from "@/shared/core/app/server/Guests";
import { Actor } from "@/shared/core/es/Actor";
import { Id } from "@/shared/type/struct/Id";

/**
 * The guest that `token` names, or a new one without a token. The guest's ID is a hash of the token, so no server keeps
 * a list of guests: an ID, which others read in events, does not give the token, and an unknown token is only a guest
 * nobody has seen. 96 bits are kept, so that no other token is found for an ID.
 */
export const guestOf = async (token: string | undefined): Promise<GuestSession> => {
  const kept = token !== undefined && Id.is(token) ? token : crypto.randomUUID();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`guest:${kept}`)));
  const id = Array.from(digest.subarray(0, 12), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { token: kept, actor: Actor.anonymous(`guest-${id}`) };
};
