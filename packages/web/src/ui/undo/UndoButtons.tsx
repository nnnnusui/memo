import { For } from "solid-js";

import type { ReferentId } from "@/core/domain/id";

import { Button } from "../Button";
import { IconButton } from "../IconButton";
import { redoIcon, undoIcon } from "../icon/names";
import { drawn } from "../keyGuide/triggers";
import { StyleIconButton } from "../style/StyleIconButton";
import { directions, undoKeys } from "./NextHints";
import { undoGuide } from "./UndoContext";
import { useUndoControls } from "./UndoStacksProvider";

const icons = { back: undoIcon, forward: redoIcon };

/** Do what the keys do in `body`, which the focus stays in. */
export const UndoButtons = (props: { body: ReferentId | undefined }) => {
  const controls = useUndoControls(() => props.body);
  return (
    <For each={directions}>
      {(direction) => (
        <IconButton as={[StyleIconButton, Button]}
          icon={icons[direction]}
          label={undoGuide[direction]}
          title={`${undoGuide[direction]} (${drawn(undoKeys[direction])})`}
          disabled={controls()?.offered(direction) !== true}
          onPointerDown={(event: PointerEvent) => event.preventDefault()}
          onApply={() => controls()?.go(direction)}
        />
      )}
    </For>
  );
};
