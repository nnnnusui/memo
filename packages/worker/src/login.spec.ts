import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { userIdOf } from "./Session";
import { cookiesOf, request } from "./testing";

const issuer = "https://accounts.google.com";

const base64url = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

/** Claims that stand in for those that the provider would put into its ID token. */
let claims: Record<string, unknown>;
let tokenRequests: URLSearchParams[];

/** The provider: its discovery document, and a token endpoint that answers any code with an ID token of `claims`. */
const provider = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const { href } = new URL(input instanceof Request ? input.url : input);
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
