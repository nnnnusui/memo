import { reach, type Network } from "./Network";

/** `name` is empty when the provider gave none. */
export type User = { id: string; name: string };

/** A way to sign in: with a provider, or by name, which only a development build of the server offers. */
export type Login = "google" | "github" | "development";

/** Who the browser is signed in as, `null` for nobody, and how it can sign in. */
export type SignIn = { user: User | null; logins: Login[] };

/** A session of the user, `current` when it is this browser's. `browser` is its `User-Agent`, `used` exact to a day. */
export type SessionInfo = { id: string; browser: string; began: number; used: number; current: boolean };

export type Account = {
  load: () => Promise<SignIn>;
  signInByName: (name: string) => Promise<User>;
  signOut: () => Promise<void>;
  /** The latest used first; empty when the session has ended. */
  sessions: () => Promise<SessionInfo[]>;
  /** Signs out the browsers of `sessions`. */
  end: (sessions: readonly string[]) => Promise<void>;
};

/** */
export const createAccount = (network: Network): Account => {
  const post = (path: string, body: unknown = {}) =>
    reach(network, path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return {
    load: async () => await (await reach(network, "/session")).json() as SignIn,
    signInByName: async (name) => {
      const response = await post("/login/development", { name });
      if (!response.ok) throw new Error(`/login/development answered ${response.status}`);
      return (await response.json() as { user: User }).user;
    },
    signOut: async () => void await post("/logout"),
    sessions: async () => {
      const response = await reach(network, "/sessions");
      return response.ok ? await response.json() as SessionInfo[] : [];
    },
    end: async (sessions) => void await post("/sessions/end", { sessions }),
  };
};
