import { dynamic, JSX } from "@solidjs/web";
import { Component, ComponentProps, omit, ParentProps, Show, ValidComponent } from "solid-js";

import { Override } from "@/shared/type/utility/Override";

/**
 * Components in an array run in order, forwarding the remaining chain through their `as`. Tags do not stop this: the
 * last tag wins after all components have run, so `["div", A, B, "section"]` runs A and B, then renders one
 * `<section>`. With nothing to render, the children alone are. Each component has to forward `as` through Polymorphic.
 */
export const Polymorphic = <As extends PolymorphicAs, Props>(p: Override<
  PolymorphicProps<As, Props>,
  {
    as: Required<PolymorphicProps<As, Props>>["as"] | undefined;
  }
>) => {
  const wrappedProps = omit(p, "as");
  const chain = (): readonly SinglePolymorphicAs[] => PolymorphicAs.flatten(p.as);
  const componentIndex = () => chain().findIndex((entry) => typeof entry === "function");
  const head = () => {
    const entries = chain();
    const index = componentIndex();
    if (index >= 0) return entries[index];
    for (let entryIndex = entries.length - 1; entryIndex >= 0; entryIndex--) {
      if (typeof entries[entryIndex] === "string") return entries[entryIndex];
    }
    return undefined;
  };
  const rest = () => {
    const index = componentIndex();
    if (index < 0) return undefined;
    const remaining = chain().filter((entry, entryIndex) => entry !== undefined && entryIndex !== index);
    return remaining.length > 0 ? remaining : undefined;
  };
  const Head = dynamic(head) as Component<Record<string, unknown>>;
  return (
    <Show when={head()} fallback={<>{(wrappedProps as ParentProps).children}</>}>
      <Head {...wrappedProps} as={rest()} />
    </Show>
  );
};

type SinglePolymorphicAs = ValidComponent | keyof JSX.HTMLElementTags | undefined;

/** An array is nested into one element (see `Polymorphic`). */
export type PolymorphicAs = SinglePolymorphicAs | readonly SinglePolymorphicAs[];

type PolymorphicAsInput = SinglePolymorphicAs | readonly (SinglePolymorphicAs | readonly SinglePolymorphicAs[])[];

/** Preserves tuple types where possible. */
type FlatAs<As, Depth extends readonly unknown[] = [1, 1, 1, 1]> = Depth extends readonly [unknown, ...infer Rest]
  ? As extends readonly []
    ? []
    : As extends readonly [infer Head, ...infer Tail]
      ? [...FlatAs<Head, Rest>, ...FlatAs<Tail, Depth>]
      : As extends readonly (infer Entry)[]
        ? FlatAs<Entry, Rest>[number][]
        : [As]
  : [As];

export const PolymorphicAs = {
  /**
   * @example
   *   PolymorphicAs.flatten(Button, p.as ?? "span"); // puts Button in front of a caller's `as`
   */
  flatten: <const T extends readonly PolymorphicAsInput[]>(...as: T): FlatAs<T> => as.flat(Infinity) as FlatAs<T>,
};

type SinglePropsOf<As> = As extends ValidComponent
  ? ComponentProps<As>
  : As extends keyof JSX.HTMLElementTags
    ? JSX.IntrinsicElements[As]
    : ParentProps;

/** Each entry of an `as` array hands its other props down to the next. */
type PropsOf<As> = As extends readonly [infer Head, ...infer Tail]
  ? Override<Omit<SinglePropsOf<Head>, "as">, PropsOf<Tail>>
  : As extends readonly []
    ? {}
    : As extends readonly (infer Entry)[]
      ? Omit<SinglePropsOf<Entry>, "as">
      : SinglePropsOf<As>;

export type PolymorphicProps<As extends PolymorphicAs, Props> = Override<
  PropsOf<As>,
  {
    as?: As;
  } & Props
>;
