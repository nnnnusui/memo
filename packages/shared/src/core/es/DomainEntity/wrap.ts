import { Call1, TypeLambda1 } from "hkt-core";

import { AnyDomainEntityAtom, DomainEntityWrapped } from "./DomainEntity";

export const wrap = <
  F extends TypeLambda1,
>() => <
  Base extends AnyDomainEntityAtom,
>(p: {
  entity: Base;
  wrap: <State>(next: State, option: { prev: Call1<F, State> }) => Call1<F, State>;
  unwrap: <State>(wrapped: Call1<F, State>) => State;
}): DomainEntityWrapped<F, Base> => {
  return {
    apply: (wrappedPrev, event) => {
      const result = p.entity.apply(p.unwrap(wrappedPrev), event);
      return p.wrap(result, { prev: wrappedPrev });
    },
    handle: (wrappedPrev, command) => {
      const result = p.entity.handle(p.unwrap(wrappedPrev), command);
      return result;
    },
  } as DomainEntityWrapped<F, Base>;
};
