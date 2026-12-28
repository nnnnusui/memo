import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { userIdOf } from "./Session";
import { cookiesOf, request } from "./testing";

const issuer = "https://accounts.google.com";

const base64url = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

/** Claims that stand in for those that the provider would put into its ID token. */
let claims: Record<string, unknown>;
let tokenRequests: URLSearchParams[];

/** What GitHub answers to the exchange of a code and to who the user is. */
let githubAnswers: { token: object; user: () => Response };
let userRequests: Headers[];

const github = (href: string, init?: RequestInit): Response => {
  if (href === "https://github.com/login/oauth/access_token") {
    tokenRequests.push(new URLSearchParams(String(init?.body)));
    return Response.json(githubAnswers.token);
  }
  if (href !== "https://api.github.com/user") throw new Error(`Unexpected request to ${href}`);
  userRequests.push(new Headers(init?.headers));
  return githubAnswers.user();
};

/** Google: its discovery document, and a token endpoint that answers any code with an ID token of `claims`. */
const provider = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const { href } = new URL(input instanceof Request ? input.url : input);
  if (href.includes("github.com")) return github(href, init);
  if (href === `${issuer}/.well-known/openid-configuration`) {
    return Response.json({
      issuer, authorization_endpoint: `${issuer}/o/oauth2/v2/auth`, token_endpoint: `${issuer}/token`,
      authorization_response_iss_parameter_supported: true, id_token_signing_alg_values_supported: ["RS256"],
    });
  }
  if (href !== `${issuer}/token`) throw new Error(`Unexpected request to ${href}`);
  tokenRequests.push(new URLSearchParams(String(init?.body)));
  const idToken = [base64url(JSON.stringify({ alg: "RS256" })), base64url(JSON.stringify(claims)), base64url("signature")].join(".");
  return Response.json({ access_token: "unused", token_type: "Bearer", expires_in: 3600, id_token: idToken });
};

beforeEach(() => {
  tokenRequests = [];
  userRequests = [];
  githubAnswers = {
    token: { access_token: "gho_1", scope: "", token_type: "bearer" },
    user: () => Response.json({ id: 1234, login: "ann", name: "Ann 安" }),
  };
  vi.stubGlobal("fetch", provider);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Begins a login in a browser, and has the provider vouch for `subject`. */
const begin = async (subject = "1234") => {
  const response = await request("/login/google");
  expect(response.status).toBe(302);
  const sent = new URL(response.headers.get("Location")!).searchParams;
  const now = Math.floor(Date.now() / 1000);
  claims = { iss: issuer, aud: sent.get("client_id"), sub: subject, name: "Ann 安", nonce: sent.get("nonce"), iat: now, exp: now + 3600 };
  return { response, sent, cookie: cookiesOf(response), state: sent.get("state")! };
};

const comeBack = (cookie: string, answer: Record<string, string>) =>
  request(`/login/callback?${new URLSearchParams({ iss: issuer, ...answer })}`, { headers: { Cookie: cookie } });

const expectFailed = (response: Response) => {
  expect(response.headers.get("Location")).toBe("/?login=failed");
  expect(cookiesOf(response)).not.toContain("session=");
};

it("signs in with the name and an ID made from the subject", async () => {
  const { response, sent, cookie, state } = await begin();
  expect(Object.fromEntries(sent)).toMatchObject({
    response_type: "code", scope: "openid profile", redirect_uri: "http://memo.test/api/login/callback", code_challenge_method: "S256",
  });
  expect(response.headers.get("Set-Cookie")).toMatch(/^login=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600$/);

  const back = await comeBack(cookie, { code: "code", state });
  expect(back.headers.get("Location")).toBe("/");
  expect(back.headers.getSetCookie()[0]).toMatch(/^login=; .*Max-Age=0/);
  const session = await (await request("/session", { headers: { Cookie: cookiesOf(back) } })).json();
  expect(session).toMatchObject({ user: { id: await userIdOf(issuer, "1234"), name: "Ann 安" } });
  expect(tokenRequests).toHaveLength(1);
  expect(Object.fromEntries(tokenRequests[0]!)).toMatchObject({ code: "code", redirect_uri: "http://memo.test/api/login/callback" });
});

it("refuses an answer with another state, or in a browser that did not begin the login", async () => {
  const { cookie, state } = await begin();
  expectFailed(await comeBack(cookie, { code: "code", state: "guessed" }));
  expectFailed(await comeBack("", { code: "code", state }));
  expectFailed(await comeBack((await begin()).cookie, { code: "code", state }));
  expectFailed(await comeBack(cookie, { code: "code", state, iss: "https://evil.test" }));
  expectFailed(await comeBack(cookie, { error: "access_denied", state }));
  expect(tokenRequests).toHaveLength(0);
});

it.each([
  ["of another issuer", { iss: "https://evil.test" }],
  ["for another client", { aud: "another" }],
  ["with another nonce", { nonce: "another" }],
  ["that expired", { exp: 1 }],
  ["without a subject", { sub: undefined }],
])("refuses an ID token %s", async (_, changed) => {
  const { cookie, state } = await begin();
  claims = { ...claims, ...changed };
  expectFailed(await comeBack(cookie, { code: "code", state }));
  expect(tokenRequests).toHaveLength(1);
});

it("sends the browser back when the provider cannot be reached", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
  expectFailed(await request("/login/google"));
});

const beginAtGitHub = async () => {
  const response = await request("/login/github");
  const location = new URL(response.headers.get("Location")!);
  return { location, cookie: cookiesOf(response), state: location.searchParams.get("state")! };
};

const userOf = async (response: Response) =>
  (await (await request("/session", { headers: { Cookie: cookiesOf(response) } })).json() as { user: { id: string; name: string } }).user;

// GitHub documents no `iss` in its answer.
const comeBackFromGitHub = (cookie: string, answer: Record<string, string>) =>
  request(`/login/callback?${new URLSearchParams(answer)}`, { headers: { Cookie: cookie } });

it("signs in with GitHub by the number of the account, asking for no scope", async () => {
  const { location, cookie, state } = await beginAtGitHub();
  expect(location.origin + location.pathname).toBe("https://github.com/login/oauth/authorize");
  expect(Object.fromEntries(location.searchParams)).toMatchObject({
    client_id: "github-client", redirect_uri: "http://memo.test/api/login/callback", code_challenge_method: "S256",
  });
  expect(location.searchParams.has("scope")).toBe(false);

  const back = await comeBackFromGitHub(cookie, { code: "code", state });
  expect(back.headers.get("Location")).toBe("/");
  const id = await userIdOf("https://github.com/login/oauth", "1234");
  expect(await userOf(back)).toEqual({ id, name: "Ann 安" });
  expect(id).not.toBe(await userIdOf(issuer, "1234"));
  expect(Object.fromEntries(tokenRequests[0]!)).toMatchObject({
    client_id: "github-client", client_secret: "github-secret", code: "code", code_verifier: expect.any(String),
  });
  expect(userRequests[0]!.get("Authorization")).toBe("Bearer gho_1");
  expect(userRequests[0]!.get("User-Agent")).toBe("memo");

  // Another login name and no display name are the same user still.
  githubAnswers.user = () => Response.json({ id: 1234, login: "ann-2", name: null });
  const again = await beginAtGitHub();
  expect(await userOf(await comeBackFromGitHub(again.cookie, { code: "code", state: again.state }))).toEqual({ id, name: "ann-2" });
});

it("refuses a login with GitHub that another browser began, or that GitHub does not vouch for", async () => {
  const { cookie, state } = await beginAtGitHub();
  expectFailed(await comeBackFromGitHub("", { code: "code", state }));
  expectFailed(await comeBackFromGitHub(cookie, { code: "code", state: "guessed" }));
  expectFailed(await comeBackFromGitHub(cookie, { error: "access_denied", state }));
  // The answer of one provider is not taken for a login with the other.
  expectFailed(await comeBack(cookie, { code: "code", state }));
  expect(tokenRequests).toHaveLength(0);

  githubAnswers.user = () => Response.json({ message: "Bad credentials" }, { status: 401 });
  expectFailed(await comeBackFromGitHub(cookie, { code: "code", state }));
  githubAnswers.user = () => Response.json({ login: "ann" });
  expectFailed(await comeBackFromGitHub(cookie, { code: "code", state }));
  // GitHub refuses a code with status 200.
  githubAnswers.token = { error: "bad_verification_code", error_description: "The code passed is incorrect or expired." };
  expectFailed(await comeBackFromGitHub(cookie, { code: "code", state }));
  expect(userRequests).toHaveLength(2);
});

it("offers no provider it does not know", async () => {
  expect((await request("/login/constructor")).status).toBe(404);
});
