import type { RejectedEdit } from "@/web/text/EditStatus";
import { cn } from "@/web/fn/cn";
import { Icon } from "@/web/ui/icon";
import { discardIcon, resendIcon } from "@/web/ui/icon/names";

/** What the buttons of a rejected edit do: send it again, or discard it; and the reason a rejection was for. */
export type StatusActions = {
  resend: (rejection: string) => void;
  discard: (rejection: string) => void;
  describe: (error: unknown) => string;
};

/**
 * The icon buttons of a rejected edit: send it again, in the warning color, and discard it, dimmed. Each fills its half
 * of its box, so the whole box can be pressed. Its title is the reason of the rejection; `label` names the toolbar, and
 * `class` can size it, as a toast does.
 */
export const RejectionActions = (p: { rejection: RejectedEdit; actions: StatusActions; label?: string; class?: string }) => (
  <span class={cn("flex text-base/none", p.class)}
    role="toolbar"
    aria-label={p.label ?? "却下された編集"}
    title={`却下: ${p.actions.describe(p.rejection.error)}`}
  >
    <button class="p-1.5 focus-visible:bg-main/15 hover:bg-main/15 text-accent"
      type="button"
      aria-label="再送"
      onClick={() => p.actions.resend(p.rejection.id)}
    >
      <Icon icon={resendIcon} />
    </button>
    <button class="p-1.5 focus-visible:bg-main/15 hover:bg-main/15 text-dim hover:text-main"
      type="button"
      aria-label="取り消し"
      onClick={() => p.actions.discard(p.rejection.id)}
    >
      <Icon icon={discardIcon} />
    </button>
  </span>
);

