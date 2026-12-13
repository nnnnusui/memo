import { Call1, TypeLambda1 } from "hkt-core";

export type FnUnionToIntersection<Union>
  = (
    Union extends unknown
      ? (value: Union) => void
      : never
  ) extends (value: infer Intersection) => void
    ? Intersection
    : never;

export type AnyFnParams = Record<string, unknown>;

export type FnByKindFromParams<
  Fn extends TypeLambda1,
  ParamsByKind extends AnyFnParams,
> = {
  [Kind in keyof ParamsByKind]: Call1<Fn, ParamsByKind[Kind]>;
};

export type FnFromParamsByKind<
  Fn extends TypeLambda1,
  ParamsByKind extends AnyFnParams,
> = FnUnionToIntersection<FnByKindFromParams<Fn, ParamsByKind>[keyof ParamsByKind]>;
