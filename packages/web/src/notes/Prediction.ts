import { aggregates } from "@/core/app/common/aggregates";
import type { Piece } from "@/core/domain/model/Piece";
import { predict } from "@/shared/core/app/client/Replica";
import { Command, streamOf, type Target } from "@/shared/core/es/runtime/Command";

import type { Step } from "./Annotate";
import type { Views } from "./Referents";

/**
 * `steps` are those of the steps asked for that change something: one that is refused, or leads to no event, is left out.
 * `reverting` takes them back, in the order to send it, and is `undefined` when a part of them cannot be. `views` reads
 * what is after them.
 */
export type Prediction = { steps: readonly Step[]; reverting: readonly Step[] | undefined; views: Views };

/**
 * Each step on what the ones before it leave. Sends nothing, so it may be asked for what is only offered. A stream that
 * the steps begin is taken back as a whole, by what takes its beginning back, but for what moved into it.
 * @example
 *   const { steps, reverting } = Prediction.of(session, [Annotate.unannotate(link)]); // reverting: restore of the link
 */
const of = (views: Views, asked: readonly Step[]): Prediction => {
  const states = new Map<string, unknown>();
  const texts = new Map<string, string>();
  const begun = new Set<string>();
  const view = (target: Target) => (states.has(streamOf(target)) ? states.get(streamOf(target)) : views.view(target));
  const steps: Step[] = [];
  let reverting: readonly Step[] | undefined = [];
  for (const step of asked) {
    const { target, kind, payload } = step;
    const aggregate = aggregates[target.kind];
    const predicted = aggregate && predict(aggregate, view(target), Command.create(kind, payload));
    if (!predicted || predicted.events.length === 0) continue;
    steps.push(step);
    const stream = streamOf(target);
    states.set(stream, predicted.state);
    if (kind === "writeText") {
      const { piece } = payload as { piece: Piece };
      texts.set(piece.id, piece.text);
    }
    for (const { before, event } of predicted.events) {
      // A block that moved in goes back to where it was.
      if (begun.has(stream) && event.kind !== "blockMovedIn") continue;
      if (before === undefined) begun.add(stream);
      const inverse = aggregate.revert?.[event.kind]?.({ state: before, event });
      reverting = inverse && reverting && [...inverse.map((each) => ({ target, ...each })), ...reverting];
    }
  }
  return { steps, reverting, views: { view, pieceText: (id) => texts.get(id) ?? views.pieceText(id) } };
};

export const Prediction = { of };
