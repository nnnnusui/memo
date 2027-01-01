import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { Details, type PieceId, type ReferentId } from "@/core/domain/id";
import { Blocks, type DocumentState } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import type { Piece } from "@/core/domain/model/Piece";
import type { ReferentState } from "@/core/domain/model/Referent";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import type { Target } from "@/shared/core/es/runtime/Command";

import type { Step } from "./Annotate";
import { Prediction } from "./Prediction";
import { Referents, type Views } from "./Referents";
import { Relations } from "./Relations";

/**
 * What takes the flow `flow` back. `made` are the referents that it created and the pieces that it wrote along with
 * them, by which an untouched one is told.
 */
export type Undoable = {
  flow: string;
  reverting: readonly Step[];
  made: { referents: readonly ReferentId[]; pieces: readonly PieceId[] };
};

/** The latest last in each. */
export type UndoStack = { back: readonly Undoable[]; forward: readonly Undoable[] };

export type Direction = keyof UndoStack;

/** So many operations, or those up to the one of the flow `through`, however many of them are passed over. */
export type Extent = number | { through: string };

export type UndoViews = Views & {
  known: (target: Target) => boolean;
  answer: (query: DiscoveryQuery) => readonly string[] | undefined;
};

/** `before` and `after` read what is around its `steps`. */
export type UndoOperation = { undoable: Undoable; steps: readonly Step[]; reverting: readonly Step[] | undefined; before: Views; after: Views };

/**
 * `operations` are in the order to apply them, and `rest` is what then stays on that side of the stack, without those
 * passed over. `needs` are the streams read for it, which ends early at an operation of which one is not known yet.
 * `views` reads what is after all of them.
 */
export type UndoPlan = {
  operations: readonly UndoOperation[];
  rest: readonly Undoable[];
  needs: readonly Target[];
  queries: readonly DiscoveryQuery[];
  views: Views;
};

const nothing: UndoStack = { back: [], forward: [] };

const limit = 100;

/** `undefined` when the steps change nothing, or cannot be taken back. `views` reads what is before them. */
const undoableOf = (views: Views, steps: readonly Step[]): Omit<Undoable, "flow"> | undefined => {
  const { steps: changing, reverting } = Prediction.of(views, steps);
  if (!reverting || reverting.length === 0) return undefined;
  const referents = changing.flatMap(({ target, kind }) => (target.kind === "referent" && kind === "create" ? [target.id as ReferentId] : []));
  const pieces = referents.length === 0
    ? []
    : changing.flatMap(({ kind, payload }) => (kind === "writeText" ? [(payload as { piece: Piece }).piece.id] : []));
  return { reverting, made: { referents, pieces } };
};

const deletes = ({ target, kind }: Step) => target.kind === "referent" && kind === "delete";

const queriesOn = (referent: ReferentId): DiscoveryQuery[] => [
  { kind: "linksFrom", id: referent },
  { kind: "linksTo", id: referent },
  { kind: "linksLabeled", relation: referent },
];

const queriesOf = ({ reverting }: Undoable): DiscoveryQuery[] =>
  reverting.flatMap((step) => (deletes(step) || step.kind === "unmarkAsRelation" ? queriesOn(step.target.id as ReferentId) : []));

const chunksIn = (views: Views, referent: ReferentId) =>
  Blocks.chunksOf((views.view({ kind: "document", id: Details.of(referent) }) as DocumentState | undefined)?.blocks ?? []);

const needsOf = (views: Views, { reverting, made }: Undoable): Target[] => [
  ...reverting.map(({ target }) => target),
  ...made.referents.filter((id) => reverting.some((step) => deletes(step) && step.target.id === id)).flatMap((id): Target[] => [
    { kind: "document", id: Details.of(id) },
    ...chunksIn(views, id).map((chunk): Target => ({ kind: "textChunk", id: chunk })),
  ]),
];

const linkIn = (views: Views, id: string) => views.view({ kind: "link", id }) as LinkState | undefined;

/** Whether nothing but the flow wrote in its details, gave it an alias or linked it. */
const isUntouched = (views: UndoViews, { reverting, made }: Undoable, referent: ReferentId): boolean => {
  const state = views.view({ kind: "referent", id: referent }) as ReferentState | undefined;
  const document = views.view({ kind: "document", id: Details.of(referent) }) as DocumentState | undefined;
  const own = new Set(reverting.map(({ target }) => target.id));
  const linked = queriesOn(referent).flatMap((query) => views.answer(query) ?? []);
  return Object.keys(state?.aliases ?? {}).length === 0
    && (document?.blocks ?? []).every(({ kind }) => kind === "text")
    && chunksIn(views, referent).every((id) =>
      (views.view({ kind: "textChunk", id }) as TextChunkState | undefined)?.placement.every(({ span }) => made.pieces.includes(span.piece)))
    && linked.every((id) => own.has(id) || linkIn(views, id)?.deleted);
};

const isUsed = (views: UndoViews, relation: ReferentId): boolean => {
  const ids = queriesOn(relation).flatMap((query) => views.answer(query) ?? []);
  const { labeled, properties } = Relations.usesOf(relation, Referents.linksOf(views, [...new Set(ids)]));
  return labeled.length + properties.length > 0;
};

const stepsNow = (views: UndoViews, undoable: Undoable): Step[] => undoable.reverting.filter((step) => {
  const id = step.target.id as ReferentId;
  if (deletes(step) && undoable.made.referents.includes(id)) return isUntouched(views, undoable, id);
  return step.kind !== "unmarkAsRelation" || !isUsed(views, id);
});

/** Back or forward from where the stack is. Changes nothing. */
const of = (views: UndoViews, stack: UndoStack, direction: Direction, extent: Extent): UndoPlan => {
  let now = views;
  let rest = stack[direction];
  const operations: UndoOperation[] = [];
  const needs: Target[] = [];
  const queries: DiscoveryQuery[] = [];
  const goesOn = () => (typeof extent === "number" ? operations.length < extent : rest.some(({ flow }) => flow === extent.through));
  for (let undoable = rest.at(-1); undoable && goesOn(); undoable = rest.at(-1)) {
    const needed = needsOf(now, undoable);
    needs.push(...needed);
    queries.push(...queriesOf(undoable));
    if (!needed.every((target) => views.known(target))) break;
    rest = rest.slice(0, -1);
    const { steps, reverting, views: after } = Prediction.of(now, stepsNow(now, undoable));
    if (steps.length === 0) continue;
    operations.push({ undoable, steps, reverting, before: now, after });
    now = { ...now, ...after };
  }
  return { operations, rest, needs, queries, views: now };
};

/** `done` is taken back next, and what was taken back before it is not done again. */
const push = (stack: UndoStack, done: Undoable): UndoStack => ({ back: [...stack.back, done].slice(-limit), forward: [] });

const remove = (stack: UndoStack, flow: string): UndoStack => ({ ...stack, back: stack.back.filter((each) => each.flow !== flow) });

/** `flows` are those that the operations of the plan were sent in. */
const applied = (stack: UndoStack, direction: Direction, { operations, rest }: UndoPlan, flows: readonly string[]): UndoStack => {
  const taken = operations.flatMap(({ undoable: { made }, reverting }, index): Undoable[] =>
    (reverting && reverting.length > 0 ? [{ flow: flows[index]!, reverting, made }] : []));
  return direction === "back"
    ? { back: rest, forward: [...stack.forward, ...taken].slice(-limit) }
    : { forward: rest, back: [...stack.back, ...taken].slice(-limit) };
};

export const UndoStack = { nothing, undoableOf, push, remove, applied };

export const UndoPlan = { of };
