import { TypeLambda1 } from "hkt-core";

import { AnyApplyParamsByKind, ApplyHkt, ApplyParamsByKindWrapped } from "./Apply";
import { AnyHandleParamsByKind, HandleHkt, HandleParamsByKindWrapped } from "./Handle";
import { FnFromParamsByKind } from "./type";

export type DomainEntityAtom<
  ApplyParamsByKind extends AnyApplyParamsByKind,
  HandleParamsByKind extends AnyHandleParamsByKind,
> = {
  apply: FnFromParamsByKind<ApplyHkt, ApplyParamsByKind>;
  handle: FnFromParamsByKind<HandleHkt, HandleParamsByKind>;
};

export type AnyDomainEntityAtom = DomainEntityAtom<AnyApplyParamsByKind, AnyHandleParamsByKind>;
export type InferHandleFromDomainEntity<Base extends AnyDomainEntityAtom>
  = Base extends DomainEntityAtom<any, infer HandleParamsByKind>
    ? HandleParamsByKind
    : never;

export type StateFromDomainEntityAtom<Base extends AnyDomainEntityAtom>
  = Base extends DomainEntityAtom<infer ApplyParamsByKind, infer HandleParamsByKind>
    ? {
      [Kind in keyof ApplyParamsByKind]: ApplyParamsByKind[Kind]["state"];
    }[keyof ApplyParamsByKind] & {
      [Kind in keyof HandleParamsByKind]: HandleParamsByKind[Kind]["state"];
    }[keyof HandleParamsByKind]
    : never;

export type DomainEntityWrapped<
  F extends TypeLambda1,
  Base extends AnyDomainEntityAtom,
> = Base extends DomainEntityAtom<infer ApplyParamsByKind, infer HandleParamsByKind>
  ? DomainEntityAtom<ApplyParamsByKindWrapped<F, ApplyParamsByKind>, HandleParamsByKindWrapped<F, HandleParamsByKind>>
  : never;
