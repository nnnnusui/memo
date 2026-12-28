import type { RejectedEdit } from "@/web/text/EditStatus";
import { cn } from "@/web/fn/cn";
import { Button } from "@/web/ui/Button";
import { ButtonMutation } from "@/web/ui/ButtonMutation";
import { Icon } from "@/web/ui/icon";
import { discardIcon, resendIcon } from "@/web/ui/icon/names";

/** What the buttons of a rejected edit do: send it again, or discard it; and the reason a rejection was for. */
export type StatusActions = {
  resend: (rejection: string) => void;
  discard: (rejection: string) => void;
  describe: (error: unknown) => string;
};

/** The size of a small button of `RejectionActions`, set by its `data-small`. */
export const smallButton = "data-[small]:p-0.5 data-[small]:rounded disabled:opacity-40";

/**
 * The icon buttons of a rejected edit: send it again, in the warning color, and discard it, dimmed. Each fills its half
 * of its box, so the whole box can be pressed. Its title is the reason of the rejection; `label` names the toolbar.
 * Sending it again is disabled while `useReadOnly()` is; discarding it only drops the client's own operation, and is
 * not. `small` makes them small buttons of their own, for the corner of a tooltip or a toast, or beside a note.
 */
export const RejectionActions = (p: { rejection: RejectedEdit; actions: StatusActions; label?: string; small?: boolean }) => (
  <span class="flex data-[small]:gap-0.5 text-base/none data-[small]:text-xs/none"
    role="toolbar"
    data-small={p.small}
    aria-label={p.label ?? "却下された編集"}
    title={`却下: ${p.actions.describe(p.rejection.error)}`}
  >
    <ButtonMutation class={cn(smallButton, "p-1.5 focus-visible:bg-main/15 hover:bg-main/15 text-accent")}
      data-small={p.small}
      aria-label="再送"
      onApply={() => p.actions.resend(p.rejection.id)}
    >
      <Icon icon={resendIcon} />
    </ButtonMutation>
    <Button class={cn(smallButton, "p-1.5 focus-visible:bg-main/15 hover:bg-main/15 text-dim hover:text-main")}
      data-small={p.small}
      aria-label="取り消し"
      onApply={() => p.actions.discard(p.rejection.id)}
    >
      <Icon icon={discardIcon} />
    </Button>
  </span>
);

