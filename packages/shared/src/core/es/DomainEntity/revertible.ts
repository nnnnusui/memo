import type { DomainCommandInput } from "../DomainCommand";
import type { AnyDomainEntityAtom, InferApplyFromDomainEntity, InferHandleFromDomainEntity } from "./DomainEntity";

/**
 * The commands that take an event back, by its kind. `state` is the one before the event. None when there is nothing to
 * take back, and `undefined` when it cannot be.
 */
export type RevertByKind<Entity extends AnyDomainEntityAtom> = {
  [Kind in keyof InferApplyFromDomainEntity<Entity>]: (p: {
    state: InferApplyFromDomainEntity<Entity>[Kind]["state"];
    event: { payload: InferApplyFromDomainEntity<Entity>[Kind]["eventPayload"] };
  }) => readonly CommandInputOf<Entity>[] | undefined;
};

type CommandInputOf<Entity extends AnyDomainEntityAtom> = {
  [Kind in keyof InferHandleFromDomainEntity<Entity>]:
  DomainCommandInput<Kind, InferHandleFromDomainEntity<Entity>[Kind]["commandPayload"]>;
}[keyof InferHandleFromDomainEntity<Entity>];

/**
 * @example
 *   DomainEntity.revertible(Link, { deleted: () => [{ kind: "restore", payload: {} }], ... });
 */
export const revertible = <Entity extends AnyDomainEntityAtom>(entity: Entity, revert: RevertByKind<Entity>) =>
  ({ ...entity, revert });
