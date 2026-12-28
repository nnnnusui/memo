import * as oauth from "oauth4webapi";
import { createValidate } from "typia";

import { Cookie } from "./Cookie";
import type { Env } from "./Env";
import { Session, userIdOf } from "./Session";

const cookie = "login";

/** In seconds. */
const lifetime = 10 * 60;

type Settings = { client: oauth.Client; authentication: oauth.ClientAuth };

const settings = (id: string | undefined, secret: string | undefined): Settings | undefined =>
  id && secret ? { client: { client_id: id }, authentication: oauth.ClientSecretPost(secret) } : undefined;

/** `subject` never changes, while `name` may, and is empty when there is none. */
type Identity = { issuer: string; subject: string; name: string };

type Provider = {
  settingsOf: (env: Env) => Settings | undefined;
  server: () => Promise<oauth.AuthorizationServer>;
  /** What a login asks for besides what every provider is asked for. */
  parameters: (nonce: string) => Record<string, string>;
  /** `response` is that of the token endpoint. Throws when it does not check out. */
  identify: (server: oauth.AuthorizationServer, client: oauth.Client, response: Response, nonce: string) => Promise<Identity>;
};

const googleIssuer = new URL("https://accounts.google.com");

const google: Provider = {
  settingsOf: (env) => settings(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
  server: async () => oauth.processDiscoveryResponse(googleIssuer, await oauth.discoveryRequest(googleIssuer)),
  parameters: (nonce) => ({ scope: "openid profile", nonce }),
  identify: async (server, client, response, nonce) => {
    // The ID token comes straight from Google over TLS, which stands for its signature (OpenID Connect Core, 3.1.3.7).
    const answer = await oauth.processAuthorizationCodeResponse(server, client, response, { expectedNonce: nonce, requireIdToken: true });
    const { iss, sub, name } = oauth.getValidatedIdTokenClaims(answer)!;
    return { issuer: iss, subject: sub, name: typeof name === "string" ? name : "" };
  },
};

const validateGitHubUser = createValidate<{ id: number; login: string; name?: string | null }>();

/**
 * GitHub documents no ID token, so its API tells who the user is. No scope is asked for, so the access token reads only
 * what is public, and it is dropped once the user is known.
 */
const github: Provider = {
  settingsOf: (env) => settings(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
  server: async () => ({
    issuer: "https://github.com/login/oauth",
    authorization_endpoint: "https://github.com/login/oauth/authorize",
    token_endpoint: "https://github.com/login/oauth/access_token",
  }),
  parameters: () => ({}),
  identify: async (server, client, response) => {
    const { access_token: token } = await oauth.processAuthorizationCodeResponse(server, client, response);
    // GitHub refuses a request without a `User-Agent`.
    const headers = new Headers({ "Accept": "application/vnd.github+json", "User-Agent": "memo" });
    const answer = await oauth.protectedResourceRequest(token, "GET", new URL("https://api.github.com/user"), headers);
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to who the user is`);
    const user = validateGitHubUser(await answer.json());
    if (!user.success) throw new Error("GitHub did not tell who the user is");
    // The login can be changed, and then be taken by another user.
    const { id, login, name } = user.data;
    return { issuer: server.issuer, subject: String(id), name: name || login };
  },
};

const providers = { google, github };

type ProviderName = keyof typeof providers;

const isProviderName = (name: string): name is ProviderName => Object.hasOwn(providers, name);

/** `callback` by the path that the page reaches it by. */
const redirectUriOf = (request: Request): string => new URL("/api/login/callback", request.url).href;

const redirect = (location: string, ...cookies: string[]): Response => {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const each of cookies) headers.append("Set-Cookie", each);
  return new Response(null, { status: 302, headers });
};

const offered = (env: Env): ProviderName[] =>
  Object.entries(providers).filter(([, provider]) => provider.settingsOf(env)).map(([name]) => name as ProviderName);

/**
 * What `callback` checks the answer by is kept in a cookie of the browser, so that a link to `callback` made in another
 * signs nobody in. `undefined` when the server does not offer the provider.
 */
const begin = async (request: Request, env: Env, name: string): Promise<Response | undefined> => {
  if (!isProviderName(name)) return undefined;
  const provider = providers[name];
  const registered = provider.settingsOf(env);
  if (!registered) return undefined;
  try {
    const { authorization_endpoint: endpoint } = await provider.server();
    const [state, nonce, verifier] = [oauth.generateRandomState(), oauth.generateRandomNonce(), oauth.generateRandomCodeVerifier()];
    const url = new URL(endpoint!);
    url.search = new URLSearchParams({
      client_id: registered.client.client_id,
      redirect_uri: redirectUriOf(request),
      response_type: "code",
      state,
      code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
      code_challenge_method: "S256",
      ...provider.parameters(nonce),
    }).toString();
    return redirect(url.href, Cookie.write(request, cookie, [name, state, nonce, verifier].join("."), lifetime));
  } catch (error) {
    console.warn("a login could not begin", error);
    return redirect("/?login=failed");
  }
};

/** Throws when anything does not match. */
const identityOf = async (request: Request, env: Env): Promise<Identity> => {
  const [name, state, nonce, verifier] = Cookie.read(request, cookie)?.split(".") ?? [];
  if (!name || !state || !nonce || !verifier || !isProviderName(name)) throw new Error("The login began in another browser, or too long ago");
  const provider = providers[name];
  const registered = provider.settingsOf(env);
  if (!registered) throw new Error(`The server is not registered with ${name}`);
  const { client, authentication } = registered;
  const server = await provider.server();
  const parameters = oauth.validateAuthResponse(server, client, new URL(request.url), state);
  const response = await oauth.authorizationCodeGrantRequest(
    server, client, authentication, parameters, redirectUriOf(request), verifier,
  );
  return provider.identify(server, client, response, nonce);
};

/** Opens the page, with `?login=failed` when nobody was signed in. */
const callback = async (request: Request, env: Env): Promise<Response> => {
  const done = Cookie.clear(request, cookie);
  try {
    const { issuer, subject, name } = await identityOf(request, env);
    return redirect("/", done, await Session.begin(request, env, { id: await userIdOf(issuer, subject), name }));
  } catch (error) {
    console.warn("a login failed", error);
    return redirect("/?login=failed", done);
  }
};

export const Login = { offered, begin, callback };
