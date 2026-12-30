import type { RejectedEdit } from "@/web/text/EditStatus";
import { cn } from "@/web/fn/cn";
import { Button } from "@/web/ui/Button";
import { ButtonMutation } from "@/web/ui/ButtonMutation";
import { Icon } from "@/web/ui/icon";
import { discardIcon, resendIcon } from "@/web/ui/icon/names";
import { RovingFocus } from "@/web/ui/rovingFocus";
import { focusedGroupClass } from "@/web/ui/toolbarClass";

export type StatusActions = {
  resend: (rejection: string) => void;
  discard: (rejection: string) => void;
  describe: (error: unknown) => string;
};

/** Applied by `data-small`. */
export const smallButton = "data-[small]:p-0.5 data-[small]:rounded disabled:opacity-40";

/**
 * Sending the edit again is disabled while `useReadOnly()` is true; discarding it only drops the client's own
 * operation, and is not. `label` names the toolbar. `small` is for the corner of a tooltip or a toast, or beside a
 * note.
 */
export const RejectionActions = (p: { rejection: RejectedEdit; actions: StatusActions; label?: string; small?: boolean }) => (
  <RovingFocus class={cn(focusedGroupClass, "rounded flex data-[small]:gap-0.5 text-base/none data-[small]:text-xs/none")}
    as="span"
    role="toolbar"
    data-small={p.small}
    aria-label={p.label ?? "却下された編集"}
    title={`却下: ${p.actions.describe(p.rejection.error)}`}
  >
    <RovingFocus.Item class={cn(smallButton, "p-1.5 data-[active]:bg-main/15 focus-visible:bg-main/15 hover:bg-main/15 text-accent")}
      as={ButtonMutation}
      value="resend"
      data-small={p.small}
      aria-label="再送"
      onApply={() => p.actions.resend(p.rejection.id)}
    >
      <Icon icon={resendIcon} />
    </RovingFocus.Item>
    <RovingFocus.Item class={cn(smallButton, "p-1.5 data-[active]:bg-main/15 focus-visible:bg-main/15 hover:bg-main/15 text-dim hover:text-main")}
      as={Button}
      value="discard"
      data-small={p.small}
      aria-label="取り消し"
      onApply={() => p.actions.discard(p.rejection.id)}
    >
      <Icon icon={discardIcon} />
    </RovingFocus.Item>
  </RovingFocus>
);

