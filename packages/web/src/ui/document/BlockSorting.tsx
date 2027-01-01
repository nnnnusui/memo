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
import { leftOfText, railAt, useRailAround, useRailHere } from "./Rails";

/** The blocks of a body, with those of the sections in it. */
export const SortableBlocks = createSortable<Body, BlockId>();

const atOf = ({ list, id }: Sorted<Body, BlockId>): BlockAt => ({ document: list.document, block: id, section: list.section });

const GhostName = (p: { session: ClientSession; at: BlockAt }) => (
  <>{Referents.summarize(Moving.textOf(p.session, p.at).trim().split("\n")[0] ?? "", 20) || "空のブロック"}</>
);

/** In pixels from the left edge of the text, where a drag straight up or down from a grip of a text stays. */
const gripReach = { left: 4, right: 12 };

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
        levelAt={({ x }, own) => {
          const root = p.root();
          if (!root) return undefined;
          const left = leftOfText(root, x);
          return left <= gripReach.left && left > -gripReach.right ? own : railAt(left);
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

/**
 * Of a text, over its left edge, in a text block. Pressing it focuses the text. As high as the block, as the toolbars of
 * the block beside it cover a part of it.
 */
export const TextGrip = (p: { onPress: () => void }) => (
  <SortableBlocks.Grip
    class={cn(
      "col-start-2 absolute inset-y-1 -left-1 w-2.5 z-2",
      "bg-base opacity-0 data-[dragging]:opacity-100 group-hover/text:opacity-100 pointer-coarse:opacity-60",
      "border border-dim/40 rounded",
      "flex justify-center items-center overflow-hidden",
      "text-dim hover:text-link",
    )}
    aria-hidden="true"
    data-testid="text-grip"
    onMouseDown={(event: MouseEvent) => event.preventDefault()}
    onClick={(event: MouseEvent) => {
      event.stopPropagation();
      p.onPress();
    }}
  >
    <Icon class="shrink-0 text-xs"
      icon={gripIcon}
    />
  </SortableBlocks.Grip>
);

/** What leads to a slot: from the line of the rail around for a text, and for a section a rail of its own, as `├─`. */
const SlotBranch = () => {
  const moves = useBlockMoves();
  const dragged = SortableBlocks.useDragged();
  const [around, own] = [useRailAround(), useRailHere()];
  const isSection = () => {
    const block = dragged();
    return block !== undefined && moves.isSection(atOf(block));
  };
  return (
    <div class="absolute -inset-y-0.5 right-full data-[rail]:border-l-2 border-link"
      // The slot is inside its border, which is as wide as the line of a rail.
      style={{ width: isSection() ? `calc(${own()} + 2px)` : around() ?? "0px" }}
      data-rail={isSection() ? "" : undefined}
      data-testid="slot-branch"
    >
      <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 border-link" />
    </div>
  );
};

/** Where what is dragged would go. */
export const BlockSlot = (p: { after: BlockId | null }) => (
  <SortableBlocks.Slot class="col-start-2 relative h-8 bg-link/10 border-2 border-dashed border-link rounded"
    after={p.after}
    aria-hidden="true"
    data-testid="block-slot"
  >
    <SlotBranch />
  </SortableBlocks.Slot>
);
