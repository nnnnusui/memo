import type { Layer, LayerSource } from "./Replica";

/**
 * Where a part of a replica's state comes from, such as one character of a text: the layer it first shows in, with
 * `added` `undefined` when that is the confirmed one, and the layer it stops showing in, when it does not show in the
 * last one. A part that shows again after it stopped counts as never removed.
 */
export type PartOrigin = { added: LayerSource | undefined; removed: LayerSource | undefined };

/**
 * The origins of the parts of a state, keyed by `keysOf`, from the layers of its replica: each part of any layer, as
 * the first layer that shows it and the one that stops showing it.
 * @example
 *   // A text chunk's visible characters: one a pending command wrote, one a rejected command removed
 *   Layers.partsOf(Replica.layers(aggregate, replica), (state) => visibleKeys(state));
 *   // Map { "p:0" => { added: undefined, removed: { layer: "rejected", ... } }, "q:0" => { added: { layer: "pending", ... } } }
 */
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

/**
 * The layer a state first exists in, as `exists` tells, such as a link that is created and not deleted: `{ source:
 * undefined }` for the confirmed layer, and `undefined` when no layer has it.
 */
const originOf = (
  layers: readonly Layer[],
  exists: (state: unknown) => boolean = (state) => state !== undefined,
): { source: LayerSource | undefined } | undefined => {
  const found = layers.find((layer) => exists(layer.state));
  return found ? { source: found.source } : undefined;
};

/**
 * Where something a client reads comes from: `fresh` from the server on a stream it has caught the client up with since
 * the client subscribed, `cache` from the server on one the client holds without that, unsubscribed or not caught up
 * yet, and `pending` or `rejected` from the client's own command.
 */
export type Origin = { kind: "fresh" } | { kind: "cache" } | { kind: "pending" | "rejected"; command: string };

/** The origin of what `source` brought, on a stream the server has caught the client up with when `live` holds. */
const originFrom = (source: LayerSource | undefined, live: boolean): Origin =>
  source === undefined ? { kind: live ? "fresh" : "cache" } : { kind: source.layer, command: source.command };

/** Reading where the parts of a replica's state come from, through its layers. */
export const Layers = { partsOf, originOf, originFrom };
