import { AnyApplyParamsByKind } from "./Apply";
import { combine } from "./combine";
import { DomainEntityAtom, StateFromDomainEntityAtom } from "./DomainEntity";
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

export type { DomainEntityAtom } from "./DomainEntity";
