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
  /**
   * The parameters of each handler, for the type checker only: no entity has this at run time. `handle` is an
   * intersection of functions, which `infer` cannot take apart, so the types that need the commands read them here.
   */
  readonly "~handles"?: HandleParamsByKind;
  /** As `~handles`, of the events. */
  readonly "~applies"?: ApplyParamsByKind;
};

export type AnyDomainEntityAtom = DomainEntityAtom<AnyApplyParamsByKind, AnyHandleParamsByKind>;
export type InferHandleFromDomainEntity<Base extends AnyDomainEntityAtom> = NonNullable<Base["~handles"]>;

export type InferApplyFromDomainEntity<Base extends AnyDomainEntityAtom> = NonNullable<Base["~applies"]>;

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
