/** The longest that a browser keeps a cookie, in seconds. */
export const longest = 400 * 24 * 60 * 60;

// Only over HTTPS may a cookie have the prefix, which keeps other hosts of the domain from setting it.
const nameFor = (url: URL, name: string): string => (url.protocol === "https:" ? `__Host-${name}` : name);

const read = (request: Request, name: string): string | undefined => {
  const full = `${nameFor(new URL(request.url), name)}=`;
  return request.headers.get("Cookie")?.split(/; */).find((pair) => pair.startsWith(full))?.slice(full.length);
};

/**
 * The `Set-Cookie` header that has the browser keep `value` for `seconds`, out of reach of the page's scripts. `value`
 * holds none of `;`, `,` and white space.
 */
const write = (request: Request, name: string, value: string, seconds: number): string => {
  const url = new URL(request.url);
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `${nameFor(url, name)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`;
};

const clear = (request: Request, name: string): string => write(request, name, "", 0);

export const Cookie = { read, write, clear };
