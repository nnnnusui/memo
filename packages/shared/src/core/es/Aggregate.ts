import { Arg0, TypeLambda1 } from "hkt-core";

import { Id } from "@/shared/type/struct/Id";
import { AnyDomainEntity, DomainEntity, StateFromDomainEntity } from "./DomainEntity";

type Aggregate<T> = {
  state: T;
  revision: number;
};
export interface AggregateHkt extends TypeLambda1 {
  return: Aggregate<Arg0<this>>;
}

const AggregateId = Id.define("AggregateId");

const define = <
  BaseEntity extends AnyDomainEntity,
  Id = typeof AggregateId.type,
>(p: {
  domain: BaseEntity;
  create: (p: { id: Id }) => StateFromDomainEntity<BaseEntity>;
}) => {
  type State = StateFromDomainEntity<BaseEntity>;
  const Create = DomainEntity.on<undefined>()((define) => ({
    created: define.apply<{ id: Id }, Aggregate<State>>(({ event }) => {
      return { revision: 0, state: p.create(event.payload) };
    }),
  }))((define) => ({
    create: define.handle<{ id: Id }, ["created"]>()(({ command }) => {
      return { ok: true, events: [{ kind: "created", payload: command.payload }] };
    }),
  }));

  const wrapped = DomainEntity.wrap<AggregateHkt>()({
    entity: p.domain,
    unwrap: (outer) => outer.state,
    wrap: (inner, { prev }) => ({ state: inner, revision: prev.revision + 1 }),
  });

  const merged = DomainEntity.combine({
    parts: {
      undefined: Create,
      defined: wrapped,
    },
    getKind: (it) => (it === undefined ? "undefined" : "defined"),
  });

  return merged;
};

export const Aggregate = {
  define,
  Id: AggregateId,
};
