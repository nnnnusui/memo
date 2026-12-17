/** A position on the canvas of a map, in pixels from its top left. */
export type Point = { x: number; y: number };

/** An edge between two nodes, by their keys, for the layouts: which way it points does not matter to them. */
export type LayoutEdge = { from: string; to: string };

/**
 * The constraints of a layered layout: `upper` is drawn on a layer above `lower`, such as a parent above a child, and
 * the two ends of a `same` edge on one layer, such as two siblings.
 */
export type LayerEdge = { kind: "above"; upper: string; lower: string } | { kind: "same"; from: string; to: string };

/** The positions of the nodes of a layout, by key, and the size of the canvas that holds them. */
export type Layout = { positions: ReadonlyMap<string, Point>; width: number; height: number };

/** The room a node gets: the distance between neighbors on a layer, and between layers. */
const gap = { x: 140, y: 100 };
/** The margin around the nodes, so labels at the edge of the canvas are not cut. */
const margin = 70;

/** Moves `positions` so that the nodes start at the margin, and gives the canvas that holds them. */
const fit = (positions: Map<string, Point>): Layout => {
  const points = [...positions.values()];
  if (points.length === 0) return { positions, width: 0, height: 0 };
  const left = Math.min(...points.map((point) => point.x));
  const top = Math.min(...points.map((point) => point.y));
  for (const [key, point] of positions) positions.set(key, { x: point.x - left + margin, y: point.y - top + margin });
  const width = Math.max(...points.map((point) => point.x)) - left + margin * 2;
  const height = Math.max(...points.map((point) => point.y)) - top + margin * 2;
  return { positions, width, height };
};

/**
 * A force-directed layout of one connected group (Fruchterman–Reingold): nodes push each other apart and edges pull
 * their ends together, for a fixed number of rounds that cool down. It starts from a circle in the order of `nodes`,
 * so it is the same for the same input. The positions are around the origin.
 */
const forceGroup = (nodes: readonly string[], edges: readonly LayoutEdge[], rounds: number): Map<string, Point> => {
  const ideal = gap.x;
  const radius = (ideal * nodes.length) / (2 * Math.PI);
  const at = new Map(nodes.map((key, index): [string, Point] => {
    const angle = (2 * Math.PI * index) / nodes.length;
    return [key, { x: radius * Math.cos(angle), y: radius * Math.sin(angle) }];
  }));
  for (let round = 0; round < rounds; round++) {
    const limit = ideal * (1 - round / rounds) + 1;
    const moves = new Map(nodes.map((key): [string, Point] => [key, { x: 0, y: 0 }]));
    const push = (key: string, dx: number, dy: number) => {
      const move = moves.get(key)!;
      move.x += dx;
      move.y += dy;
    };
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = at.get(nodes[i]!)!;
        const b = at.get(nodes[j]!)!;
        const dx = a.x - b.x || 0.01;
        const dy = a.y - b.y;
        const strength = (ideal * ideal) / (dx * dx + dy * dy);
        push(nodes[i]!, dx * strength, dy * strength);
        push(nodes[j]!, -dx * strength, -dy * strength);
      }
    }
    for (const { from, to } of edges) {
      const a = at.get(from)!;
      const b = at.get(to)!;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const strength = Math.hypot(dx, dy) / ideal;
      push(from, -dx * strength, -dy * strength);
      push(to, dx * strength, dy * strength);
    }
    for (const [key, move] of moves) {
      const length = Math.hypot(move.x, move.y);
      if (length === 0) continue;
      const step = Math.min(length, limit) / length;
      const point = at.get(key)!;
      at.set(key, { x: point.x + move.x * step, y: point.y + move.y * step });
    }
  }
  return at;
};

/** The connected groups of `nodes` through `edges`, each in the order of `nodes`, in the order of their first node. */
const groupsOf = (nodes: readonly string[], edges: readonly LayoutEdge[]): string[][] => {
  const root = new Map(nodes.map((key) => [key, key]));
  const find = (key: string): string => {
    const up = root.get(key)!;
    if (up === key) return key;
    const top = find(up);
    root.set(key, top);
    return top;
  };
  for (const { from, to } of edges) root.set(find(from), find(to));
  const groups = new Map<string, string[]>();
  for (const key of nodes) groups.set(find(key), [...(groups.get(find(key)) ?? []), key]);
  return [...groups.values()];
};

/**
 * A force-directed layout: each connected group laid out on its own by `forceGroup`, then the groups placed in rows,
 * the largest first, so groups that share no edge sit side by side instead of being pushed apart.
 * @example
 *   Layout.force(["a", "b", "c"], [{ from: "a", to: "b" }]).positions.get("a"); // { x: …, y: … }
 */
const force = (nodes: readonly string[], edges: readonly LayoutEdge[], rounds = 300): Layout => {
  const known = new Set(nodes);
  const links = edges.filter((edge) => edge.from !== edge.to && known.has(edge.from) && known.has(edge.to));
  const boxes = groupsOf(nodes, links)
    .map((group) => {
      const inGroup = new Set(group);
      const at = forceGroup(group, links.filter((edge) => inGroup.has(edge.from)), rounds);
      const points = [...at.values()];
      const left = Math.min(...points.map((point) => point.x));
      const top = Math.min(...points.map((point) => point.y));
      const width = Math.max(...points.map((point) => point.x)) - left;
      const height = Math.max(...points.map((point) => point.y)) - top;
      return { at, left, top, width, height, size: group.length };
    })
    .sort((a, b) => b.size - a.size);
  const area = boxes.reduce((sum, box) => sum + (box.width + gap.x) * (box.height + gap.y), 0);
  const row = Math.max(...boxes.map((box) => box.width), Math.sqrt(area) * 1.3);
  const positions = new Map<string, Point>();
  let x = 0;
  let y = 0;
  let tallest = 0;
  for (const box of boxes) {
    if (x > 0 && x + box.width > row) {
      x = 0;
      y += tallest + gap.y;
      tallest = 0;
    }
    for (const [key, point] of box.at) positions.set(key, { x: point.x - box.left + x, y: point.y - box.top + y });
    x += box.width + gap.x;
    tallest = Math.max(tallest, box.height);
  }
  return fit(positions);
};

/**
 * The layer of each node: an `above` edge puts its lower end at least one layer below its upper end, and the ends of a
 * `same` edge share the lower of their layers, so a spouse of a parent is on the parent's layer. Layers only move
 * down, from the top one, for as many rounds as there are nodes, so a cycle ends.
 */
const ranks = (nodes: readonly string[], edges: readonly LayerEdge[]): Map<string, number> => {
  const rank = new Map(nodes.map((key) => [key, 0]));
  const lower = (key: string, value: number): boolean => {
    if (!rank.has(key) || rank.get(key)! >= value) return false;
    rank.set(key, value);
    return true;
  };
  for (let round = 0; round <= nodes.length; round++) {
    let changed = false;
    for (const edge of edges) {
      if (edge.kind === "above") {
        if (edge.upper !== edge.lower && rank.has(edge.upper)) changed = lower(edge.lower, rank.get(edge.upper)! + 1) || changed;
      } else if (rank.has(edge.from) && rank.has(edge.to)) {
        const shared = Math.max(rank.get(edge.from)!, rank.get(edge.to)!);
        changed = lower(edge.from, shared) || changed;
        changed = lower(edge.to, shared) || changed;
      }
    }
    if (!changed) break;
  }
  return rank;
};

/**
 * A layered layout, such as a family tree: each node on its layer from `ranks`, and the nodes of a layer ordered by
 * the mean position of their neighbors on the layers next to it, for a few sweeps down and up, so fewer edges cross.
 * Ties keep the order of `nodes`, so it is the same for the same input.
 */
const layered = (nodes: readonly string[], edges: readonly LayerEdge[]): Layout => {
  const rank = ranks(nodes, edges);
  const depth = Math.max(0, ...rank.values());
  const layers: string[][] = Array.from({ length: depth + 1 }, () => []);
  for (const key of nodes) layers[rank.get(key)!]!.push(key);
  const neighbors = new Map<string, string[]>(nodes.map((key) => [key, []]));
  for (const edge of edges) {
    const [a, b] = edge.kind === "above" ? [edge.upper, edge.lower] : [edge.from, edge.to];
    neighbors.get(a)?.push(b);
    neighbors.get(b)?.push(a);
  }
  const indexOf = new Map<string, number>();
  const index = () => layers.forEach((layer) => layer.forEach((key, at) => indexOf.set(key, at)));
  index();
  const order = (layer: string[], from: number) => {
    const weight = (key: string) => {
      const near = (neighbors.get(key) ?? []).filter((other) => rank.get(other) === from);
      return near.length === 0 ? indexOf.get(key)! : near.reduce((sum, other) => sum + indexOf.get(other)!, 0) / near.length;
    };
    const weights = new Map(layer.map((key) => [key, weight(key)]));
    layer.sort((a, b) => weights.get(a)! - weights.get(b)! || indexOf.get(a)! - indexOf.get(b)!);
  };
  for (let sweep = 0; sweep < 4; sweep++) {
    for (let at = 1; at <= depth; at++) order(layers[at]!, at - 1);
    index();
    for (let at = depth - 1; at >= 0; at--) order(layers[at]!, at + 1);
    index();
  }
  const widest = Math.max(...layers.map((layer) => layer.length));
  const positions = new Map<string, Point>();
  layers.forEach((layer, at) => {
    const offset = ((widest - layer.length) * gap.x) / 2;
    layer.forEach((key, column) => positions.set(key, { x: offset + column * gap.x, y: at * gap.y }));
  });
  return fit(positions);
};

/** The layouts of a relation map: pure functions of their input. */
export const Layout = { force, layered, ranks };
