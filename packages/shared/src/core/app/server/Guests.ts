import { Actor } from "@/shared/core/es/Actor";

/** `token` is the guest's secret; the ID of `actor` is public. */
export type GuestSession = { token: string; actor: Actor };

/**
 * The token and the guest ID are drawn separately, so that reading the ID in an event does not let anyone act as that
 * guest.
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
