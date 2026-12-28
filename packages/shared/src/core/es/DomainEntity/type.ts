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

/**
 * With no kind, a function that returns nothing: the intersection of none would be `unknown`, which is no entity,
 * though a state that handles nothing, such as a deleted one, is.
 */
export type FnFromParamsByKind<
  Fn extends TypeLambda1,
  ParamsByKind extends AnyFnParams,
> = [keyof ParamsByKind] extends [never]
  ? (state: unknown, input: unknown) => never
  : FnUnionToIntersection<FnByKindFromParams<Fn, ParamsByKind>[keyof ParamsByKind]>;
