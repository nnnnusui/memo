import { createContext, createSignal, Show, useContext, type Accessor, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { ReadOnly, useReadOnly } from "@/web/fn/context/ReadOnly";

import { Button } from "./Button";
import { Icon } from "./icon";
import { editDoneIcon, editIcon } from "./icon/names";

/** `writable`: whether the user may edit the part at all. `label` names the part on the buttons that switch it. */
export type EditModeState = {
  label: string;
  editing: Accessor<boolean>;
  writable: Accessor<boolean>;
  setEditing: (editing: boolean) => void;
};

const EditModeContext = createContext<EditModeState | undefined>(undefined);

export const useEditMode = (): EditModeState | undefined => useContext(EditModeContext);

/**
 * The content is read-only unless it is being edited and `writable`, whatever the mode around it.
 * @example
 *   <EditMode label="ペイン" writable={mayWrite(role())} initial><EditToggle />...</EditMode>
 */
export const EditMode = (props: ParentProps<{ label: string; writable: boolean; initial?: boolean }>) => {
  const [editing, setEditing] = createSignal(props.initial ?? false);
  const state: EditModeState = {
    get label() {
      return props.label;
    },
    editing,
    writable: () => props.writable,
    setEditing,
  };
  const readOnly = () => !editing() || !props.writable;
  return (
    <EditModeContext value={state}>
      <ReadOnly value={readOnly}>{props.children}</ReadOnly>
    </EditModeContext>
  );
};

export const editToggleLabel = (mode: EditModeState): string =>
  (mode.editing() ? `${mode.label}の編集を終える` : `${mode.label}を編集`);

/** Not drawn for a user who may not edit the part. */
export const EditToggle = (props: { class?: string }) => {
  const mode = useEditMode();
  return (
    <Show when={mode?.writable() ? mode : undefined}>
      {(current) => (
        <Button class={cn("p-0.5 rounded text-sm/none text-dim data-[editing]:text-link hover:text-link", props.class)}
          aria-label={editToggleLabel(current())}
          aria-pressed={current().editing() ? "true" : "false"}
          title={current().editing() ? "編集を終える" : "編集する"}
          data-editing={current().editing() ? "" : undefined}
          onApply={() => current().setEditing(!current().editing())}
        >
          <Icon icon={current().editing() ? editDoneIcon : editIcon} />
        </Button>
      )}
    </Show>
  );
};

/**
 * @example
 *   <EditScope label="詳細" writable={mayWrite(role())}><TextChunkView ... /></EditScope>
 */
export const EditScope = (props: ParentProps<{ label: string; writable: boolean; class?: string }>) => (
  <EditMode label={props.label} writable={props.writable}>
    <div class={cn("flex items-start gap-1", props.class)}
      data-testid="edit-scope"
    >
      <div class="flex-1 min-w-0">{props.children}</div>
      <EditToggle />
    </div>
  </EditMode>
);

/** Leaves its children out while `useReadOnly()` is true. */
export const Editable = (props: ParentProps) => {
  const readOnly = useReadOnly();
  return <Show when={!readOnly()}>{props.children}</Show>;
};
