import { Show } from "solid-js";

import type { Step } from "@/web/notes/Annotate";

import { ButtonMutation } from "../ButtonMutation";
import { Editable } from "../EditScope";
import type { Operation } from "../operation";
import { textButtonClass } from "./textButtonClass";

/** Not drawn while there are no `steps`. */
export const RestoreButton = (props: { steps: readonly Step[]; operation: Operation; label: string }) => (
  <Editable>
    <Show when={props.steps.length > 0}>
      <ButtonMutation class={textButtonClass}
        onApply={() => props.operation.send(props.steps)}
      >
        {props.label}
      </ButtonMutation>
    </Show>
  </Editable>
);
