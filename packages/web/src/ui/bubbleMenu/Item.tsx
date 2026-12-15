import { omit, type ParentProps } from "solid-js";

import { Button } from "@/web/ui/Button";
import { Polymorphic, type PolymorphicProps } from "@/web/ui/render/Polymorphic";

import { useBubbleMenu, type BubbleSelection } from "./Root";

/**
 * An action of the menu: a Button that closes the menu, clearing the selection, then gives `onApply` the selection
 * it was open for.
 */
export const Item = (p: PolymorphicProps<typeof Button, ParentProps<{ onApply: (selection: BubbleSelection) => void }>>) => {
  const wrappedProps = omit(p, "onApply");
  const menu = useBubbleMenu();

  return (
    <Polymorphic {...wrappedProps}
      as={Button}
      onApply={() => {
        const selection = menu.selection;
        menu.close();
        if (selection) p.onApply(selection);
      }}
    />
  );
};
