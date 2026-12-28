import type { Layer, LayerSource } from "./Replica";

/** `added` is `undefined` for the confirmed layer. A part that shows again after it stopped counts as never removed. */
export type PartOrigin = { added: LayerSource | undefined; removed: LayerSource | undefined };

const partsOf = (layers: readonly Layer[], keysOf: (state: unknown) => Iterable<string>): Map<string, PartOrigin> => {
  const origins = new Map<string, PartOrigin>();
  let previous = new Set<string>();
  for (const { state, source } of layers) {
    const keys = new Set(state === undefined ? [] : keysOf(state));
    for (const key of keys) {
      const known = origins.get(key);
      if (!known) origins.set(key, { added: source, removed: undefined });
      else if (!previous.has(key)) known.removed = undefined;
    }
    for (const key of previous) {
      if (!keys.has(key)) origins.get(key)!.removed = source;
    }
    previous = keys;
  }
  return origins;
};

/** `undefined` when no layer has it, as the `source` of the confirmed layer is `undefined`. */
const originOf = (
  layers: readonly Layer[],
  exists: (state: unknown) => boolean = (state) => state !== undefined,
): { source: LayerSource | undefined } | undefined => {
  const found = layers.find((layer) => exists(layer.state));
  return found ? { source: found.source } : undefined;
};

export type Origin = { kind: "fresh" } | { kind: "cache" } | { kind: "pending" | "rejected"; command: string };

const originFrom = (source: LayerSource | undefined, live: boolean): Origin =>
  source === undefined ? { kind: live ? "fresh" : "cache" } : { kind: source.layer, command: source.command };

export const Layers = { partsOf, originOf, originFrom };
