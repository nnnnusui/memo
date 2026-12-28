/** The token is a secret, so it is kept apart from anything shown, and only the server reads it. */
export type GuestTokenStore = { load: () => string | undefined; save: (token: string) => void };

export const memoryGuestToken = (): GuestTokenStore => {
  let token: string | undefined;
  return { load: () => token, save: (next) => { token = next; } };
};

/** In memory when the page has no storage, such as while prerendering or when the browser refuses it. */
export const localGuestToken = (key: string): GuestTokenStore => {
  const fallback = memoryGuestToken();
  const storage = (): Storage | undefined => {
    try {
      return globalThis.localStorage;
    } catch {
      return undefined;
    }
  };
  return {
    load: () => {
      try {
        return storage()?.getItem(key) ?? fallback.load();
      } catch {
        return fallback.load();
      }
    },
    save: (token) => {
      fallback.save(token);
      try {
        storage()?.setItem(key, token);
      } catch {
        // The token stays in memory only.
      }
    },
  };
};
