import type { DomainCommand } from "../DomainCommand";
import { AnyApplyParamsByKind } from "./Apply";
import { combine } from "./combine";
import { DomainEntityAtom, InferHandleFromDomainEntity, StateFromDomainEntityAtom } from "./DomainEntity";
import { AnyHandleParamsByKind } from "./Handle";
import { on } from "./on";
import { wrap } from "./wrap";

export const DomainEntity = {
  combine,
  on,
  wrap,
};

export type DomainEntity<
  ApplyParamsByKind extends AnyApplyParamsByKind,
  HandleParamsByKind extends AnyHandleParamsByKind,
> = DomainEntityAtom<ApplyParamsByKind, HandleParamsByKind>;
export type AnyDomainEntity = DomainEntity<AnyApplyParamsByKind, AnyHandleParamsByKind>;
export type StateFromDomainEntity<T extends AnyDomainEntity> = StateFromDomainEntityAtom<T>;

/**
 * Every command an entity handles, as one union discriminated by `kind`: the type a command sent to it must have.
 * @example
 *   type TextChunkCommand = CommandFromDomainEntity<typeof TextChunk>;
 *   // DomainCommand<"create", { … }> | DomainCommand<"writeText", { … }> | …
 */
export type CommandFromDomainEntity<T extends AnyDomainEntity> = {
  [Kind in keyof InferHandleFromDomainEntity<T>]: DomainCommand<
    InferHandleFromDomainEntity<T>[Kind]["commandKind"],
    InferHandleFromDomainEntity<T>[Kind]["commandPayload"]
  >;
}[keyof InferHandleFromDomainEntity<T>];

export type { DomainEntityAtom } from "./DomainEntity";
