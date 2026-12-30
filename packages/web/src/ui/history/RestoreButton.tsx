import type { Step } from "@/web/notes/Annotate";

import { ButtonMutation } from "../ButtonMutation";
import { restoreIcon } from "../icon/names";
import { IconButton } from "../IconButton";
import type { Operation } from "../operation";
import { RovingFocus } from "../rovingFocus";
import { StyleActionButton } from "../style/StyleActionButton";

/** `small` is for beside a note in a tooltip. */
export const RestoreButton = (props: { steps: readonly Step[]; operation: Operation; label: string; small?: boolean }) => (
  <RovingFocus.Item class="rounded-md text-base/none data-[small]:text-xs/none text-main"
    value="restore"
    data-small={props.small}
    as={[StyleActionButton, IconButton, ButtonMutation]}
    icon={restoreIcon}
    label={props.label}
    onApply={() => props.operation.send(props.steps)}
  />
);
