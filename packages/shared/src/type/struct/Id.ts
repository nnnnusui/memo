import { uuidv7 } from "@/shared/fn/uuidv7";
import { AnyBrand, Branded, Unbrand } from "@/shared/type/utility/Branded";

type Raw = string;

/** The form of a UUID, as Typia's `Format<"uuid">` checks it. */
const uuidForm = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * A UUID v7 string, as `generate` makes it.
 * @scope *
 */
export type Id = Branded<Raw, typeof __id>;

/** @scope * */
export const Id = (() => {
  /** Wraps `raw` as it is, without checking its form (see `is`). */
  const from = (raw: string): Id => Branded.from<Raw, typeof __id>(raw);

  const generate = (): Id => from(uuidv7());

  const unbrand = (id: Id): Raw => Branded.unbrand(id);

  /**
   * Whether `raw` has the form of a UUID, of any version, as an ID that a client sends must: the system derives IDs of
   * other versions from the IDs it is sent, and a sender could otherwise claim one.
   * @example
   *   Id.is("0195f3a1-7c2e-7a10-9b3d-1f2e3d4c5b6a"); // true
   *   Id.is("existing-id-value"); // false
   */
  const is = (raw: string): boolean => uuidForm.test(raw);

  const idFn = {
    generate,
    from,
    unbrand,
    is,
  };

  const define = <Brand extends AnyBrand>(__brand: Brand): IdDefinition<Brand> => {
    const generate = (): Branded<Id, Brand> => Branded.from<Id, Brand>(idFn.generate());

    const from = (raw: Raw): Branded<Id, Brand> => Branded.from<Id, Brand>(idFn.from(raw));

    const unbrand = (branded: Branded<Id, Brand>): Unbrand<Branded<Id, Brand>, Brand> => branded;

    return {
      generate,
      from,
      unbrand,
      type: "" as Branded<Id, Brand>,
    };
  };

  return {
    ...idFn,
    define,
  };
})();

export const __id = "id" as const;

export type IdDefinition<Brand extends AnyBrand> = {
  generate: () => Branded<Id, Brand>;
  from: (raw: string) => Branded<Id, Brand>;
  unbrand: (value: Branded<Id, Brand>) => Unbrand<Branded<Id, Brand>, Brand>;
  type: Branded<Id, Brand>;
};
