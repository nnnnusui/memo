import { afterEach, describe, expect, it, vi } from "vitest";

import { loadIcon } from "./loadIcon";

const respond = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadIcon", () => {
  it("fetches an icon by prefix and name, with the set's size when the icon has none", async () => {
    const fetch = respond({ width: 24, height: 24, icons: { close: { body: "<path d='M0'/>" } } });
    vi.stubGlobal("fetch", fetch);
    expect(await loadIcon("mdi:close")).toEqual({ body: "<path d='M0'/>", width: 24, height: 24 });
    expect(fetch).toHaveBeenCalledWith("https://api.iconify.design/mdi.json?icons=close");
  });

  it("fetches each name once", async () => {
    const fetch = respond({ icons: { once: { body: "<g/>" } } });
    vi.stubGlobal("fetch", fetch);
    await loadIcon("test:once");
    expect(await loadIcon("test:once")).toEqual({ body: "<g/>", width: 16, height: 16 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("follows an alias to its parent icon", async () => {
    vi.stubGlobal("fetch", respond({
      icons: { parent: { body: "<g/>", width: 20, height: 20 } },
      aliases: { child: { parent: "parent", width: 10 } },
    }));
    expect(await loadIcon("test:child")).toEqual({ body: "<g/>", width: 10, height: 20 });
  });

  it("gives undefined for an unknown icon or a failed request, and tries again later", async () => {
    vi.stubGlobal("fetch", respond({ icons: {} }));
    expect(await loadIcon("test:missing")).toBeUndefined();
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("offline");
    }));
    expect(await loadIcon("test:offline")).toBeUndefined();
    vi.stubGlobal("fetch", respond({ icons: { offline: { body: "<g/>" } } }));
    expect(await loadIcon("test:offline")).toEqual({ body: "<g/>", width: 16, height: 16 });
  });

  it("gives undefined for a name without a prefix", async () => {
    expect(await loadIcon("close")).toBeUndefined();
  });
});
