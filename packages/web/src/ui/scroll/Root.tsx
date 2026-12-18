import type { FactoryArgs } from "./context";
import { omit, ParentProps } from "solid-js";

import { Polymorphic, PolymorphicAs, PolymorphicProps } from "@/web/ui/render/Polymorphic";

/** Holds the scroll's state for its parts; rendered as a `<div>` by default. */
export const RootFactory = ({ api, Context }: FactoryArgs) => <
  const As extends PolymorphicAs = "div",
>(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const wrappedProps = omit(p, "as");

  return (
    <Context value={api}>
      <Polymorphic {...wrappedProps as PolymorphicProps<"div", ParentProps>} as={p.as ?? "div"} />
    </Context>
  );
};
