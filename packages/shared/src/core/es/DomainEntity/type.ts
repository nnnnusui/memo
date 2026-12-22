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
 * The one function that takes every kind of `ParamsByKind`, as an intersection of a function per kind. With no kind,
 * it is a function that returns nothing, as it throws on whatever it is given, so an entity of a state that handles no
 * command and applies no event, such as a deleted one, is still an entity: the intersection of no function would be
 * `unknown`.
 */
export type FnFromParamsByKind<
  Fn extends TypeLambda1,
  ParamsByKind extends AnyFnParams,
> = [keyof ParamsByKind] extends [never]
  ? (state: unknown, input: unknown) => never
  : FnUnionToIntersection<FnByKindFromParams<Fn, ParamsByKind>[keyof ParamsByKind]>;
