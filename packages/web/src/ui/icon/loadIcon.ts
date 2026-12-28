export type IconData = { body: string; width: number; height: number };

const apiOrigin = "https://api.iconify.design";

/** The response of `/{prefix}.json?icons=…`. Sizes left out default to the set's, then to 16. */
type IconSetResponse = {
  width?: number;
  height?: number;
  icons?: Record<string, { body: string; width?: number; height?: number }>;
  aliases?: Record<string, { parent: string; width?: number; height?: number }>;
};

const cache = new Map<string, Promise<IconData | undefined>>();

const fetchIcon = async (name: string): Promise<IconData | undefined> => {
  const [prefix, icon] = name.split(":");
  if (!prefix || !icon) return undefined;
  const response = await fetch(`${apiOrigin}/${prefix}.json?icons=${encodeURIComponent(icon)}`);
  if (!response.ok) return undefined;
  const set = (await response.json()) as IconSetResponse;
  const alias = set.aliases?.[icon];
  const found = set.icons?.[icon] ?? (alias ? set.icons?.[alias.parent] : undefined);
  if (!found) return undefined;
  return {
    body: found.body,
    width: alias?.width ?? found.width ?? set.width ?? 16,
    height: alias?.height ?? found.height ?? set.height ?? 16,
  };
};

/**
 * Once per name for the page. `undefined` when the name is malformed or unknown, or the icon cannot be fetched, such as
 * while offline; a failed load is tried again on the next call.
 *
 * Icons are fetched rather than bundled, so that no icon set is installed or deployed.
 * @example
 *   const icon = await loadIcon("mdi:comment-plus-outline"); // { body: "<path …/>", width: 24, height: 24 }
 */
export const loadIcon = (name: string): Promise<IconData | undefined> => {
  const cached = cache.get(name);
  if (cached) return cached;
  const loading = fetchIcon(name).catch(() => undefined).then((data) => {
    if (!data) cache.delete(name);
    return data;
  });
  cache.set(name, loading);
  return loading;
};
