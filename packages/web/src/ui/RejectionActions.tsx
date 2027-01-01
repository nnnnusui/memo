import type { RejectedEdit } from "@/web/text/EditStatus";
import { Button } from "@/web/ui/Button";
import { ButtonMutation } from "@/web/ui/ButtonMutation";
import { Icon } from "@/web/ui/icon";
import { discardIcon, resendIcon } from "@/web/ui/icon/names";
import { RovingFocus } from "@/web/ui/rovingFocus";
import { StyleActionButton } from "@/web/ui/style/StyleActionButton";
import { StyleFocusedGroup } from "@/web/ui/style/StyleFocusedGroup";

export type StatusActions = {
  resend: (rejection: string) => void;
  discard: (rejection: string) => void;
  describe: (error: unknown) => string;
};

/**
 * Sending the edit again is disabled while `useReadOnly()` is true; discarding it only drops the client's own
 * operation, and is not. `label` names the toolbar. `small` is for the corner of a tooltip or a toast, or beside a
 * note.
 */
export const RejectionActions = (p: { rejection: RejectedEdit; actions: StatusActions; label?: string; small?: boolean }) => (
  <RovingFocus class="relative rounded flex data-[small]:gap-0.5 text-base/none data-[small]:text-xs/none"
    as={[StyleFocusedGroup, "span"]}
    role="toolbar"
    data-small={p.small}
    aria-label={p.label ?? "却下された編集"}
    title={`却下: ${p.actions.describe(p.rejection.error)}`}
  >
    <RovingFocus.Item class="text-accent"
      as={[StyleActionButton, ButtonMutation]}
      value="resend"
      data-small={p.small}
      aria-label="再送"
      onApply={() => p.actions.resend(p.rejection.id)}
    >
      <Icon icon={resendIcon} />
    </RovingFocus.Item>
    <RovingFocus.Item class="text-dim hover:text-main"
      as={[StyleActionButton, Button]}
      value="discard"
      data-small={p.small}
      aria-label="取り消し"
      onApply={() => p.actions.discard(p.rejection.id)}
    >
      <Icon icon={discardIcon} />
    </RovingFocus.Item>
  </RovingFocus>
);

