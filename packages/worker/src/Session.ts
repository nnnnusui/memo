import { Id } from "@/shared/type/struct/Id";

import { Cookie, longest } from "./Cookie";
import { sha256 } from "./Digest";
import { userOf, type Env } from "./Env";

const cookie = "session";

/** Who a request comes from, by the cookie of a session. */
export type Session = { id: string; user: string; name: string };

/**
 * The ID of the user that `issuer` calls `subject`: a hash of both, in the form of a UUID, so that it can name Durable
 * Objects. Its version digit is 8, which no ID that a client makes has.
 */
export const userIdOf = async (issuer: string, subject: string): Promise<string> => {
  const hex = await sha256(`user:${JSON.stringify([issuer, subject])}`);
  return [hex.slice(0, 8), hex.slice(8, 12), `8${hex.slice(13, 16)}`, `a${hex.slice(17, 20)}`, hex.slice(20, 32)].join("-");
};

/** The session of `request`, or `undefined` when it has none, or has ended. */
const of = async (request: Request, env: Env): Promise<Session | undefined> => {
  const [user = "", id = "", secret = ""] = Cookie.read(request, cookie)?.split(".") ?? [];
  if (!Id.is(user) || !Id.is(id) || secret === "") return undefined;
  const resumed = await userOf(env, user).resume(id, secret);
  return resumed && { id, user, name: resumed.name };
};

/** Signs `user` in, in place of whom the browser of `request` was signed in as. Answers the `Set-Cookie` header. */
const begin = async (request: Request, env: Env, user: { id: string; name: string }): Promise<string> => {
  const before = await of(request, env);
  if (before) await userOf(env, before.user).end([before.id]);
  const { session, secret } = await userOf(env, user.id).signIn(user.name, (request.headers.get("User-Agent") ?? "").slice(0, 300));
  return Cookie.write(request, cookie, [user.id, session, secret].join("."), longest);
};

/** The `Set-Cookie` header that has the browser keep the session for as long as it can from now on. */
const renew = (request: Request): string => Cookie.write(request, cookie, Cookie.read(request, cookie) ?? "", longest);

const clear = (request: Request): string => Cookie.clear(request, cookie);

/** */
export const Session = { of, begin, renew, clear };
