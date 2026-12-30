import { omit, type ParentProps } from "solid-js";

import type { Override } from "@/shared/type/utility/Override";
import { Button } from "@/web/ui/Button";
import { PolymorphicAs, type PolymorphicProps } from "@/web/ui/render/Polymorphic";
import { RovingFocus } from "@/web/ui/rovingFocus";

import { useBubbleMenu, type BubbleSelection } from "./Root";

/** `value` names it in the menu. Closes the menu, which clears the selection, then gives `onApply` the selection it was open for. */
export const Item = (p: Override<PolymorphicProps<typeof Button, {}>, ParentProps<{
  as?: PolymorphicAs;
  value: string;
  onApply: (selection: BubbleSelection) => void;
}>>) => {
  const wrappedProps = omit(p, "as", "onApply");
  const menu = useBubbleMenu();

  return (
    <RovingFocus.Item {...wrappedProps}
      as={PolymorphicAs.flatten(p.as, Button)}
      onApply={() => {
        const selection = menu.selection;
        menu.close();
        if (selection) p.onApply(selection);
      }}
    />
  );
};
