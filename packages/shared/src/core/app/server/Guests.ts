import { Actor } from "@/shared/core/es/Actor";

/** A guest's credential and the actor it names. The token is the guest's secret; the actor's ID is public. */
export type GuestSession = { token: string; actor: Actor };

/**
 * The guests a server knows, by the secret token each one presents.
 *
 * - The token and the guest ID are drawn separately, so reading a guest ID in an event, where it names a creator,
 *   does not let anyone act as that guest.
 * - A client never chooses its guest ID: it presents a token, and an unknown or missing token gets a new guest.
 * - The guests live as long as the registry. A server whose store persists keeps them in it too, or a guest who comes
 *   back becomes someone new.
 * @example
 *   const guests = createGuestRegistry();
 *   const first = guests.resume(undefined);       // a new guest
 *   guests.resume(first.token).actor;             // the same guest again
 */
export const createGuestRegistry = (generate: () => string = () => crypto.randomUUID()) => {
  const byToken = new Map<string, Actor>();

  const resume = (token: string | undefined): GuestSession => {
    const known = token === undefined ? undefined : byToken.get(token);
    if (token !== undefined && known) return { token, actor: known };
    const next = { token: generate(), actor: Actor.anonymous(`guest-${generate().slice(0, 8)}`) };
    byToken.set(next.token, next.actor);
    return next;
  };

  return { resume };
};

export type GuestRegistry = ReturnType<typeof createGuestRegistry>;
