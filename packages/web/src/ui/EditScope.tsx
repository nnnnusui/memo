import { createSignal, Show, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { ReadOnly, useReadOnly } from "@/web/fn/context/ReadOnly";

import { Button } from "./Button";
import { Icon } from "./icon";
import { editDoneIcon, editIcon } from "./icon/names";

/**
 * A part that is read by default and edited on its own: its children are read-only, whatever the mode around it,
 * until the icon button beside them starts editing them, and again once it ends it. While `writable` is false, as
 * for a user who only reads, they stay read-only and the button is not drawn. `label` names the part in the button.
 * @example
 * ```tsx
 * <EditScope label="詳細" writable={mayWrite(role())}><SectionView ... /></EditScope>
 * ```
 */
export const EditScope = (props: ParentProps<{ label: string; writable: boolean; class?: string }>) => {
  const [editing, setEditing] = createSignal(false);
  const readOnly = () => !editing() || !props.writable;
  return (
    <div class={cn("flex items-start gap-1", props.class)}
      data-testid="edit-scope"
      data-editing={readOnly() ? undefined : ""}
    >
      <div class="flex-1 min-w-0">
        <ReadOnly value={readOnly}>{props.children}</ReadOnly>
      </div>
      <Show when={props.writable}>
        <Button class="p-0.5 rounded text-sm/none text-dim data-[editing]:text-link hover:text-link"
          aria-label={editing() ? `${props.label}の編集を終える` : `${props.label}を編集`}
          aria-pressed={editing() ? "true" : "false"}
          title={editing() ? "編集を終える" : "編集する"}
          data-editing={editing() ? "" : undefined}
          onApply={() => setEditing(!editing())}
        >
          <Icon icon={editing() ? editDoneIcon : editIcon} />
        </Button>
      </Show>
    </div>
  );
};

/** Its children, only while `useReadOnly()` is not: the means of editing, which are not drawn while it is read. */
export const Editable = (props: ParentProps) => {
  const readOnly = useReadOnly();
  return <Show when={!readOnly()}>{props.children}</Show>;
};
