import { cn } from "@/web/fn/cn";
import type { Step } from "@/web/notes/Annotate";

import { ButtonMutation } from "../ButtonMutation";
import { restoreIcon } from "../icon/names";
import { IconButton } from "../IconButton";
import type { Operation } from "../operation";
import { smallButton } from "../RejectionActions";

/** `small` is for beside a note in a tooltip. */
export const RestoreButton = (props: { steps: readonly Step[]; operation: Operation; label: string; small?: boolean }) => (
  <IconButton
    class={cn(
      smallButton,
      "p-1.5 focus-visible:bg-main/15 hover:bg-main/15 rounded-md",
      "text-base/none data-[small]:text-xs/none text-main",
    )}
    data-small={props.small}
    as={ButtonMutation}
    icon={restoreIcon}
    label={props.label}
    onApply={() => props.operation.send(props.steps)}
  />
);
