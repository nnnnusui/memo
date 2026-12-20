import { createContext, createSignal, Show, useContext, type Accessor, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { ReadOnly, useReadOnly } from "@/web/fn/context/ReadOnly";

import { Button } from "./Button";
import { Icon } from "./icon";
import { editDoneIcon, editIcon } from "./icon/names";

/**
 * Whether a part is being edited, and whether its user may edit it at all: what `EditMode` provides, and the
 * `ReadOnly` it gives its content. `label` names the part on the buttons that switch it.
 */
export type EditModeState = {
  label: string;
  editing: Accessor<boolean>;
  writable: Accessor<boolean>;
  setEditing: (editing: boolean) => void;
};

const EditModeContext = createContext<EditModeState | undefined>(undefined);

/** The nearest `EditMode`, or `undefined` outside of any. */
export const useEditMode = (): EditModeState | undefined => useContext(EditModeContext);

/**
 * A part with its own mode, whatever the mode around it: its content is read-only unless it is being edited and
 * `writable`, which is false for a user who only reads. It starts edited when `initial` is. The `EditToggle` and the
 * selection menu of a text in it switch it.
 * @example
 * ```tsx
 * <EditMode label="ペイン" writable={mayWrite(role())} initial><EditToggle />...</EditMode>
 * ```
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

/** What the button that switches `mode` says: to edit it, or to end editing it. */
export const editToggleLabel = (mode: EditModeState): string =>
  (mode.editing() ? `${mode.label}の編集を終える` : `${mode.label}を編集`);

/**
 * The icon button that switches the nearest `EditMode`: a pen starts editing it, and a check ends it. It is not drawn
 * for a user who may not edit it.
 */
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
 * A part that is read by default and edited on its own, with its `EditToggle` beside it.
 * @example
 * ```tsx
 * <EditScope label="詳細" writable={mayWrite(role())}><TextChunkView ... /></EditScope>
 * ```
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

/** Its children, only while `useReadOnly()` is not: the means of editing, which are not drawn while it is read. */
export const Editable = (props: ParentProps) => {
  const readOnly = useReadOnly();
  return <Show when={!readOnly()}>{props.children}</Show>;
};
