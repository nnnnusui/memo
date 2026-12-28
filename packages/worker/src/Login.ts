import * as oauth from "oauth4webapi";

import { Cookie } from "./Cookie";
import type { Env } from "./Env";
import { Session, userIdOf } from "./Session";

const google = new URL("https://accounts.google.com");

const cookie = "login";

/** How long a login may take, in seconds. */
const lifetime = 10 * 60;

type Settings = { client: oauth.Client; authentication: oauth.ClientAuth };

const settingsOf = ({ GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret }: Env): Settings | undefined =>
  id && secret ? { client: { client_id: id }, authentication: oauth.ClientSecretPost(secret) } : undefined;

const discover = async (): Promise<oauth.AuthorizationServer> =>
  oauth.processDiscoveryResponse(google, await oauth.discoveryRequest(google));

/** Where the provider sends the browser back to: `callback`, as the page reaches it. */
const redirectUriOf = (request: Request): string => new URL("/api/login/callback", request.url).href;

const redirect = (location: string, ...cookies: string[]): Response => {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const each of cookies) headers.append("Set-Cookie", each);
  return new Response(null, { status: 302, headers });
};

/** Whether the owner of the server registered it with Google, so that `begin` can be used. */
const offered = (env: Env): boolean => settingsOf(env) !== undefined;

/**
 * Sends the browser to Google. What `callback` checks the answer by is kept in a cookie of that browser, so that a link
 * to `callback` made in another signs nobody in.
 */
const begin = async (request: Request, env: Env): Promise<Response | undefined> => {
  const settings = settingsOf(env);
  if (!settings) return undefined;
  try {
    const { authorization_endpoint: endpoint } = await discover();
    const [state, nonce, verifier] = [oauth.generateRandomState(), oauth.generateRandomNonce(), oauth.generateRandomCodeVerifier()];
    const url = new URL(endpoint!);
    url.search = new URLSearchParams({
      client_id: settings.client.client_id,
      redirect_uri: redirectUriOf(request),
      response_type: "code",
      scope: "openid profile",
      state,
      nonce,
      code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
      code_challenge_method: "S256",
    }).toString();
    return redirect(url.href, Cookie.write(request, cookie, [state, nonce, verifier].join("."), lifetime));
  } catch (error) {
    console.warn("a login could not begin", error);
    return redirect("/?login=failed");
  }
};

/** The user that Google answers `request` with, the redirect back from it. Throws when anything does not match. */
const userOf = async (request: Request, { client, authentication }: Settings): Promise<{ id: string; name: string }> => {
  const [state, nonce, verifier] = Cookie.read(request, cookie)?.split(".") ?? [];
  if (!state || !nonce || !verifier) throw new Error("The login began in another browser, or too long ago");
  const server = await discover();
  const parameters = oauth.validateAuthResponse(server, client, new URL(request.url), state);
  const response = await oauth.authorizationCodeGrantRequest(
    server, client, authentication, parameters, redirectUriOf(request), verifier,
  );
  // The ID token comes straight from Google over TLS, which stands for its signature (OpenID Connect Core, 3.1.3.7).
  const answer = await oauth.processAuthorizationCodeResponse(server, client, response, { expectedNonce: nonce, requireIdToken: true });
  const { iss, sub, name } = oauth.getValidatedIdTokenClaims(answer)!;
  return { id: await userIdOf(iss, sub), name: typeof name === "string" ? name : "" };
};

/** Signs in the user whom the provider sends back, and opens the page, with `?login=failed` when nobody was. */
const callback = async (request: Request, env: Env): Promise<Response | undefined> => {
  const settings = settingsOf(env);
  if (!settings) return undefined;
  const done = Cookie.clear(request, cookie);
  try {
    return redirect("/", done, await Session.begin(request, env, await userOf(request, settings)));
  } catch (error) {
    console.warn("a login failed", error);
    return redirect("/?login=failed", done);
  }
};

/** Signing in with Google, by the authorization code flow of OpenID Connect with PKCE. */
export const Login = { offered, begin, callback };
