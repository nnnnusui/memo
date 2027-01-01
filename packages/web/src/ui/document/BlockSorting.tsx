import { createContext, useContext, type ParentProps } from "solid-js";

import type { BlockId } from "@/core/domain/id";
import { cn } from "@/web/fn/cn";
import { Moving } from "@/web/notes/Moving";
import type { BlockAt, Body } from "@/web/notes/Nesting";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { Icon } from "../icon";
import { gripIcon } from "../icon/names";
import { createSortable, type Sorted } from "../sortable";
import { useBlockMoves } from "./BlockMoves";
import { railAt, useRailAround } from "./Rails";

/** The blocks of a body, with those of the sections in it. */
export const SortableBlocks = createSortable<Body, BlockId>();

const atOf = ({ list, id }: Sorted<Body, BlockId>): BlockAt => ({ document: list.document, block: id, section: list.section });

const GhostName = (p: { session: ClientSession; at: BlockAt }) => (
  <>{Referents.summarize(Moving.textOf(p.session, p.at).trim().split("\n")[0] ?? "", 20) || "空のブロック"}</>
);

const SortingContext = createContext(false);

/** The outermost body and those embedded in it share one. `root` is the grid of the outermost. */
export const ProvideBlockSorting = (p: ParentProps<{ session: ClientSession; root: () => HTMLElement | undefined }>) => {
  const moves = useBlockMoves();
  if (useContext(SortingContext)) return <>{p.children}</>;
  return (
    <SortingContext value={true}>
      <SortableBlocks
        canPlace={(block, { list, after }) => Moving.allows(p.session, atOf(block), { ...list, after })}
        onPlace={(block, { list, after }) => moves.to(atOf(block), { ...list, after })}
        levelAt={({ x }) => {
          const root = p.root();
          return root && railAt(root, x);
        }}
      >
        {p.children}
        <SortableBlocks.Ghost class="max-w-60 px-2 py-1 bg-panel shadow-lg border border-dim/40 rounded truncate text-sm">
          {(block) => <GhostName session={p.session} at={atOf(block)} />}
        </SortableBlocks.Ghost>
      </SortableBlocks>
    </SortingContext>
  );
};

/** Of a text, left of the rails around it. Pressing it focuses the text. */
export const TextGrip = (p: { onPress: () => void }) => {
  const rail = useRailAround();
  return (
    <SortableBlocks.Grip
      class={cn(
        "col-start-1 col-end-2 absolute inset-y-0 w-3 z-1",
        "opacity-0 data-[dragging]:opacity-100 hover:opacity-100 pointer-coarse:opacity-60",
        "flex justify-center items-center",
        "text-dim",
      )}
      style={{ right: rail() ?? "0px" }}
      aria-hidden="true"
      data-testid="text-grip"
      onMouseDown={(event: MouseEvent) => event.preventDefault()}
      onClick={(event: MouseEvent) => {
        event.stopPropagation();
        p.onPress();
      }}
    >
      <Icon class="shrink-0 text-sm"
        icon={gripIcon}
      />
    </SortableBlocks.Grip>
  );
};

/** Where what is dragged would go, with the line of the rail around led to it. */
export const BlockSlot = (p: { after: BlockId | null }) => {
  const rail = useRailAround();
  return (
    <SortableBlocks.Slot class="col-start-2 relative h-8 bg-link/10 border-2 border-dashed border-link rounded"
      after={p.after}
      aria-hidden="true"
      data-testid="block-slot"
    >
      <div class="absolute top-1/2 right-full border-t-2 border-link"
        style={{ width: rail() ?? "0px" }}
      />
    </SortableBlocks.Slot>
  );
};
