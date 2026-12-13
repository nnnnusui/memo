import { AnyObject } from "./AnyObject";
import { IfNever } from "./IfNever";
import { Ifs } from "./Ifs";
import { Simplify } from "./Simplify";

/**
 * Utility type for branding primitive types (nominal typing).
 *
 * If T is already Branded, merges the __brand property (union of brands).
 *
 * @example
 *   declare const __brandId: unique symbol;
 *   type Id = Branded<string, typeof __brandId>;
 *   declare const __brandUserId: unique symbol;
 *   type UserId = Branded<Id, typeof __brandUserId>;
 *   const id: UserId = Branded.from<UserId>("abc")
 *
 * @scope *
 */
export type Branded<T, Brand extends AnyBrand>
  = T extends { readonly [__brand]: infer B }
    // ? Branded<Unbrand<T>, keyof B | Brand>
    ? SimplifyIfObject<
      Unbrand<T> & { readonly [__brand]: Simplify<B & { readonly [K in Brand]: unknown }> },
      Unbrand<T>
    >
    : SimplifyIfObject<
      T & { readonly [__brand]: { readonly [K in Brand]: unknown } },
      T
    >;

export const Branded = (() => {
  /**
   * Type-safe conversion to a branded type. Enforces the base type of the brand.
   * @example
   *   Branded.from<Branded<string, typeof __brandId>>("abc") // value must be string
   */
  const from = <Raw, Brand extends AnyBrand>(value: Raw): Branded<Raw, Brand> => value as Branded<Raw, Brand>;

  const unbrand = <B extends Branded<unknown, AnyBrand>>(from: B): Unbrand<B> => from as Unbrand<B>;

  const define = <Brand extends AnyBrand, Raw>(__brand: Brand, raw: Raw): BrandedDefinition<Brand, Raw> => {
    const from = (raw: Raw): Branded<Raw, Brand> => Branded.from<Raw, Brand>(raw);

    const unbrand = (branded: Branded<Raw, Brand>): Raw => Branded.unbrand(branded) as Raw;

    return {
      from,
      unbrand,
      type: raw as Branded<Raw, Brand>,
    };
  };

  return {
    from,
    unbrand,
    define,
  };
})();

export const __brand = "__brand" as const;

/**
 * Removes the brands everywhere in a type, in objects and arrays too, keeping literal types: what a value of it is at
 * runtime. For Typia, which cannot validate a branded primitive (see `Rpc.branded`).
 * @example
 *   type R = UnbrandDeep<{ key: Branded<string, "Key">; kind: "a" | "b" }> // { key: string; kind: "a" | "b" }
 * @scope *
 */
export type UnbrandDeep<T>
  = T extends { readonly [__brand]: unknown } ? Unbrand<T>
    : T extends (...args: never[]) => unknown ? T
      : T extends readonly (infer Item)[] ? UnbrandDeep<Item>[]
        : T extends object ? { [K in keyof T]: UnbrandDeep<T[K]> }
          : T;

/**
 * Whether a brand is anywhere in a type, a few levels deep.
 * @scope *
 */
export type HasBrand<T, Depth extends unknown[] = []>
  = Depth["length"] extends 6 ? false
    : T extends { readonly [__brand]: unknown } ? true
      : T extends (...args: never[]) => unknown ? false
        : T extends readonly (infer Item)[] ? HasBrand<Item, [...Depth, 0]>
          : T extends object ? (true extends { [K in keyof T]-?: HasBrand<T[K], [...Depth, 0]> }[keyof T] ? true : false)
            : false;

/**
 * Recursively removes all Branded __brand properties, yielding the underlying primitive type.
 * @example
 *   type S = Unbrand<Branded<string, "Id">> // string
 *   type S2 = Unbrand<Branded<Branded<string, "Id">, "UserId">> // string
 * @scope *
 */
export type Unbrand<T, SpecifiedBrand extends AnyBrand = never>
  = IfNever<
    SpecifiedBrand,
    UnbrandAll<T>,
    T extends { readonly [__brand]: infer B }
      ? IfNever<
        keyof Omit<B, SpecifiedBrand>,
        UnbrandAll<T>,
        SimplifyIfObject<
          UnbrandAll<T> & {
            readonly [__brand]: Simplify<Omit<B, SpecifiedBrand>>;
          },
          UnbrandAll<T>
        >
      >
      : T
  >;

type UnbrandAll<T>
  = Ifs<[
    string extends Omit<T, typeof __brand> ? string : never,
    number extends Omit<T, typeof __brand> ? number : never,
    boolean extends Omit<T, typeof __brand> ? boolean : never,
    symbol extends Omit<T, typeof __brand> ? symbol : never,
    bigint extends Omit<T, typeof __brand> ? bigint : never,
    undefined extends Omit<T, typeof __brand> ? undefined : never,
    null extends Omit<T, typeof __brand> ? null : never,
    Omit<T, typeof __brand>,
  ]>;

type SimplifyIfObject<T, ObjCond>
  = ObjCond extends AnyObject
    ? Simplify<T>
    : T;

/** @scope * */
export type AnyBrand = symbol | string;

export type BrandedDefinition<Brand extends AnyBrand, Raw> = {
  from: (raw: Raw) => Branded<Raw, Brand>;
  unbrand: (value: Branded<Raw, Brand>) => Raw;
  type: Branded<Raw, Brand>;
};
