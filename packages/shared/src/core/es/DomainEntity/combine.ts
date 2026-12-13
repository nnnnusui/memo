import type { AnyApplyParams, AnyApplyParamsByKind } from "./Apply";
import type { AnyHandleParams, AnyHandleParamsByKind } from "./Handle";

import { DomainCommand } from "../DomainCommand";
import { DomainEvent } from "../DomainEvent";
import { AnyDomainEntityAtom, DomainEntityAtom, StateFromDomainEntityAtom } from "./DomainEntity";

export const combine = <
  AtomMap extends AnyAtomMap,
>(p: {
  parts: AtomMap;
  getKind: (state: StateFromAtomMap<AtomMap>) => keyof AtomMap;
}): DomainEntityCombined<AtomMap> => {
  const partOf = (state: StateFromAtomMap<AtomMap>) => {
    const kind = p.getKind(state);
    const part = p.parts[kind];
    if (!part) throw new Error(`No part defined for kind: ${String(kind)}`);
    return part;
  };
  return {
    apply: (state: StateFromAtomMap<AtomMap>, event: DomainEvent<unknown, unknown>) => {
      const part = partOf(state);
      return part.apply(state, event);
    },
    handle: (state: StateFromAtomMap<AtomMap>, command: DomainCommand<unknown, unknown>) => {
      const part = partOf(state);
      return part.handle(state, command);
    },
  } as DomainEntityCombined<AtomMap>;
};

type AnyAtomMap = Record<PropertyKey, AnyDomainEntityAtom>;
type StateFromAtomMap<AtomMap extends AnyAtomMap> = {
  [Kind in keyof AtomMap]: AtomMap[Kind] extends AnyDomainEntityAtom
    ? StateFromDomainEntityAtom<AtomMap[Kind]>
    : never;
}[keyof AtomMap];

export type DomainEntityCombined<AtomMap extends AnyAtomMap>
  = DomainEntityAtom<
    ApplyParamsByKindCombined<AtomMap>,
    HandleParamsByKindCombined<AtomMap>
  >;

export type ApplyParamsByKindCombined<AtomMap extends AnyAtomMap>
  = MergeParamsByKind<AnyApplyParams, ApplyParamsByKindUnion<AtomMap>>;

export type HandleParamsByKindCombined<AtomMap extends AnyAtomMap>
  = MergeParamsByKind<AnyHandleParams, HandleParamsByKindUnion<AtomMap>>;

type ApplyParamsByKindUnion<AtomMap extends AnyAtomMap>
  = ApplyParamsByKindOf<AtomMap[keyof AtomMap]>;
type ApplyParamsByKindOf<Atom extends AnyDomainEntityAtom>
  = Atom extends DomainEntityAtom<
    infer ApplyParamsByKind extends AnyApplyParamsByKind,
    any
  > ? ApplyParamsByKind : never;

type HandleParamsByKindUnion<AtomMap extends AnyAtomMap>
  = HandleParamsByKindOf<AtomMap[keyof AtomMap]>;
type HandleParamsByKindOf<Atom extends AnyDomainEntityAtom>
  = Atom extends DomainEntityAtom<
    any,
    infer HandleParamsByKind extends AnyHandleParamsByKind
  > ? HandleParamsByKind : never;

type MergeParamsByKind<
  Params extends object,
  ParamsByKindUnion extends Record<PropertyKey, Params>,
> = {
  [Kind in (
    ParamsByKindUnion extends unknown ? keyof ParamsByKindUnion : never
  )]: ParamsByKindUnion extends Record<PropertyKey, Params>
    ? Kind extends keyof ParamsByKindUnion
      ? ParamsByKindUnion[Kind]
      : never
    : never;
};
