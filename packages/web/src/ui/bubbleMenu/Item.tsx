import { omit, type ParentProps } from "solid-js";

import { Button } from "@/web/ui/Button";
import type { PolymorphicProps } from "@/web/ui/render/Polymorphic";
import { RovingFocus } from "@/web/ui/rovingFocus";

import { useBubbleMenu, type BubbleSelection } from "./Root";

/** `value` names it in the menu. Closes the menu, which clears the selection, then gives `onApply` the selection it was open for. */
export const Item = (p: PolymorphicProps<typeof Button, ParentProps<{ value: string; onApply: (selection: BubbleSelection) => void }>>) => {
  const wrappedProps = omit(p, "onApply");
  const menu = useBubbleMenu();

  return (
    <RovingFocus.Item {...wrappedProps}
      as={Button}
      onApply={() => {
        const selection = menu.selection;
        menu.close();
        if (selection) p.onApply(selection);
      }}
    />
  );
};
