import type { DomainEvent, DomainEventInput } from "../DomainEvent";
import { Arg0, Call1, TypeLambda1 } from "hkt-core";

export type AnyApplyParams = {
  state: any;
  eventKind: any;
  eventPayload: any;
  result: any;
};
export type ApplyParams<T extends AnyApplyParams> = T;
export type AnyApplyParamsByKind = Record<PropertyKey, AnyApplyParams>;

export type Apply<Params extends AnyApplyParams>
  = (
    state: Params["state"],
    event: DomainEvent<Params["eventKind"], Params["eventPayload"]>,
  ) => Params["result"];
export interface ApplyHkt extends TypeLambda1 {
  return: Apply<Arg0<this>>;
}

export type AnyApplyByKind = Record<PropertyKey, (state: any, event: DomainEvent<string, any>) => unknown>;

export type ApplyParamsByKindFromApply<ApplyByKind extends AnyApplyByKind> = {
  [Kind in keyof ApplyByKind]: {
    state: Parameters<ApplyByKind[Kind]>[0];
    eventKind: Kind;
    eventPayload: Parameters<ApplyByKind[Kind]>[1] extends DomainEvent<string, infer Payload> ? Payload : never;
    result: ReturnType<ApplyByKind[Kind]>;
  };
};

export type EventInputsFromApplyParamsByKind<
  ApplyParamsByKind extends AnyApplyParamsByKind,
  Kinds extends readonly PropertyKey[],
>
  = Kinds extends readonly [infer FirstKind, ...infer RestKinds]
    ? FirstKind extends keyof ApplyParamsByKind
      ? [DomainEventInput<FirstKind, ApplyParamsByKind[FirstKind]["eventPayload"]>, ...EventInputsFromApplyParamsByKind<ApplyParamsByKind, RestKinds extends readonly PropertyKey[] ? RestKinds : []>]
      : EventInputsFromApplyParamsByKind<ApplyParamsByKind, RestKinds extends readonly PropertyKey[] ? RestKinds : []>
    : [];
export type EventInputsFromApplyByKind<
  ApplyByKind extends AnyApplyByKind,
  Kinds extends readonly PropertyKey[],
> = EventInputsFromApplyParamsByKind<ApplyParamsByKindFromApply<ApplyByKind>, Kinds>;

export type ApplyParamsWrapped<
  Wrapper extends TypeLambda1,
  Base extends AnyApplyParams,
> = {
  state: Call1<Wrapper, Base["state"]>;
  eventKind: Base["eventKind"];
  eventPayload: Base["eventPayload"];
  result: Call1<Wrapper, Base["result"]>;
};
export type ApplyParamsByKindWrapped<
  Wrapper extends TypeLambda1,
  Base extends AnyApplyParamsByKind,
> = {
  [Kind in keyof Base]: ApplyParamsWrapped<Wrapper, Base[Kind]>;
};
