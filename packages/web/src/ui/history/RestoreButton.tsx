import type { Step } from "@/web/notes/Annotate";

import { ButtonMutation } from "../ButtonMutation";
import { restoreIcon } from "../icon/names";
import { IconButton } from "../IconButton";
import type { Operation } from "../operation";
import { contentToolbarButtonClass } from "../toolbarClass";

export const RestoreButton = (props: { steps: readonly Step[]; operation: Operation; label: string }) => (
  <IconButton class={contentToolbarButtonClass}
    as={ButtonMutation}
    icon={restoreIcon}
    label={props.label}
    onApply={() => props.operation.send(props.steps)}
  />
);
