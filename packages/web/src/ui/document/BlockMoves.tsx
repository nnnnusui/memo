import { createContext, createEffect, createSignal, Show, untrack, useContext, type ParentProps } from "solid-js";

import type { BlockId } from "@/core/domain/id";
import type { Step } from "@/web/notes/Annotate";
import { Moving } from "@/web/notes/Moving";
import { Nesting, type BlockAt, type NestingMove, type Place } from "@/web/notes/Nesting";
import type { ClientSession } from "@/web/sync/ClientSession";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";

import { ButtonMutation } from "../ButtonMutation";
import { moveDownIcon, moveHereIcon, moveUpIcon, pickUpIcon } from "../icon/names";
import { IconButton } from "../IconButton";
import type { Operation } from "../operation";
import { RovingFocus } from "../rovingFocus";
import { focusMoved, keepFocus } from "./keepFocus";

/** Of the clipboard, with the ID of the block that was cut. */
const blockFormat = "application/x-memo-block";

const createBlockMoves = (p: { session: ClientSession; operation: Operation; root: () => HTMLElement | undefined }) => {
  const { session } = p;
  const [pickedAt, setPicked] = createSignal<BlockAt | undefined>(undefined, { ownedWrite: true });
  const picked = () => {
    const at = pickedAt();
    return at && Moving.moves(session, at) ? at : undefined;
  };
  const move = (at: BlockAt, stepsOf: () => readonly Step[], follow = false) => {
    const root = p.root();
    const restoreFocus = root && (follow ? () => focusMoved(root, at) : keepFocus(root, at));
    // Has a draft being typed committed first.
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.isContentEditable) active.blur();
    const steps = stepsOf();
    if (steps.length > 0) p.operation.send(steps);
    restoreFocus?.();
  };
  const to = (at: BlockAt, place: Place, follow?: boolean) =>
    move(at, () => (Moving.allows(session, at, place) ? Moving.steps(session, at, place) : []), follow);
  const takesPicked = (place: Place): boolean => {
    const at = picked();
    return at !== undefined && Moving.allows(session, at, place);
  };
  const movePicked = (place: Place) => {
    const at = picked();
    setPicked(undefined);
    if (at) to(at, place, true);
  };
  const [cutBlock, setCutBlock] = createSignal<BlockId | undefined>(undefined, { ownedWrite: true });
  const isCut = () => cutBlock() !== undefined && picked()?.block === cutBlock();
  // What is copied after it takes its place in the clipboard.
  createEffect(isCut, (cut) => {
    if (!cut) return undefined;
    const release = () => setPicked(undefined);
    document.addEventListener("copy", release, true);
    document.addEventListener("cut", release, true);
    return () => {
      document.removeEventListener("copy", release, true);
      document.removeEventListener("cut", release, true);
    };
  });
  return {
    to,
    nest: (at: BlockAt, { to: place, alone }: NestingMove) => move(at, () => Moving.steps(session, at, place, alone)),
    next: (at: BlockAt, by: "up" | "down") => Moving.next(session, at, by),
    /** The block that is to be moved to a place chosen next, until it is or another is picked. */
    picked,
    isPicked: (at: BlockAt) => picked()?.block === at.block && picked()?.document === at.document,
    pick: (at: BlockAt | undefined) => {
      setPicked(() => at);
      setCutBlock(undefined);
    },
    takesPicked,
    movePicked,
    isSection: ({ document, block }: BlockAt) => Nesting.blocksOf(session, document).some(({ id, kind }) => id === block && kind === "embed"),
    moves: (at: BlockAt) => Moving.moves(session, at),
    isCut,
    cut: (at: BlockAt, clipboard: DataTransfer) => {
      clipboard.setData(blockFormat, at.block);
      clipboard.setData("text/plain", Moving.textOf(session, at));
      setPicked(() => at);
      setCutBlock(() => at.block);
    },
    /** Whether the clipboard has the block that is picked up, which then goes to `place` if it may. */
    paste: (place: Place, clipboard: DataTransfer): boolean => {
      const at = picked();
      if (!at || clipboard.getData(blockFormat) !== at.block) return false;
      if (takesPicked(place)) movePicked(place);
      return true;
    },
  };
};

type BlockMoves = ReturnType<typeof createBlockMoves>;

const BlockMovesContext = createContext<BlockMoves | null>(null);

/** The outermost body and those embedded in it share one. */
export const ProvideBlockMoves = (p: ParentProps<Parameters<typeof createBlockMoves>[0]>) => {
  const outer = useContext(BlockMovesContext);
  // An outermost body keeps its session.
  const own = outer ?? untrack(() => createBlockMoves({ session: p.session, operation: p.operation, root: p.root }));
  return <BlockMovesContext value={own}>{p.children}</BlockMovesContext>;
};

export const useBlockMoves = (): BlockMoves => {
  const moves = useContext(BlockMovesContext);
  if (!moves) throw new Error("useBlockMoves is used outside a BodyView");
  return moves;
};

/** For a block that moves. */
export const MoveButtons = (props: { at: BlockAt }) => {
  const moves = useBlockMoves();
  const go = (by: "up" | "down") => {
    const place = moves.next(props.at, by);
    if (place) moves.to(props.at, place);
  };
  return (
    <>
      <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
        value="up"
        icon={moveUpIcon}
        label="上へ移動"
        disabled={moves.next(props.at, "up") === undefined}
        onApply={() => go("up")}
      />
      <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
        value="down"
        icon={moveDownIcon}
        label="下へ移動"
        disabled={moves.next(props.at, "down") === undefined}
        onApply={() => go("down")}
      />
      <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
        value="pick"
        icon={pickUpIcon}
        label="移動先を選ぶ"
        title={moves.isPicked(props.at) ? "移動をやめる" : "移動先を選ぶ"}
        aria-pressed={moves.isPicked(props.at) ? "true" : "false"}
        onApply={() => moves.pick(moves.isPicked(props.at) ? undefined : props.at)}
      />
    </>
  );
};

/** While a block is picked up that may go to `place`. `side` goes before the name of the button, such as 直後に. */
export const MoveHereButton = (props: { place: Place; side?: string | undefined }) => {
  const moves = useBlockMoves();
  return (
    <Show when={moves.takesPicked(props.place)}>
      <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
        value="moveHere"
        icon={moveHereIcon}
        label={`${props.side ?? "ここに"}移動`}
        onApply={() => moves.movePicked(props.place)}
      />
    </Show>
  );
};
