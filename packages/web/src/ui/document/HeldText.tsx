import { createContext, createSignal, onCleanup, useContext, type ParentProps } from "solid-js";

import type { TextChunkId } from "@/core/domain/id";
import { Annotate } from "@/web/notes/Annotate";
import { Nesting, type BlockAt, type NestingMove, type PlacedText, type TextPlace } from "@/web/notes/Nesting";
import type { ClientSession } from "@/web/sync/ClientSession";

import type { Operation } from "../operation";

/** `sent` is where the text was before, if it was sent there, which the held flow removes. */
type Held = { flow: string; placed: PlacedText; sent: BlockAt | undefined };

/**
 * The text that was added or moved last, whose flow is held until the focus first leaves it. The outermost body and
 * those embedded in it share one.
 */
const createHeldText = (session: ClientSession) => {
  // Beside the signal, as a signal gives a value just written only after the next flush.
  let now: Held | undefined;
  const [changed, setChanged] = createSignal(0, { ownedWrite: true });
  let unfocused: TextChunkId | undefined;

  const heldOf = (chunk: TextChunkId): Held | undefined => {
    void changed();
    return now?.placed.chunk === chunk && session.statusOf(now.flow).kind === "held" ? now : undefined;
  };
  const hold = (operation: Operation, placed: PlacedText, sent?: { at: BlockAt; place: TextPlace }) => {
    unfocused = placed.chunk;
    const removal = sent ? [Annotate.removeBlock(sent.place.at.document, sent.place.at.block)] : [];
    now = { flow: operation.hold([...placed.steps, ...removal]), placed, sent: sent?.at };
    setChanged((count) => count + 1);
  };

  return {
    has: (chunk: TextChunkId) => heldOf(chunk) !== undefined,
    /** Whether the text, now on the page, is to take the focus, which it is told once. */
    takeFocus: (chunk: TextChunkId): boolean => {
      if (unfocused !== chunk) return false;
      unfocused = undefined;
      return true;
    },
    add: (operation: Operation, placed: PlacedText) => {
      // Has a draft being typed committed first, as that would send the flow if it came after.
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.isContentEditable) active.blur();
      hold(operation, placed);
    },
    /** Of the text `chunk` at `at`. `undefined` where it cannot move. */
    moveOf: (chunk: TextChunkId, at: BlockAt, by: "deeper" | "shallower"): NestingMove | undefined =>
      Nesting[by](session, heldOf(chunk)?.placed ?? Nesting.placeOf(session, at)),
    move: (operation: Operation, chunk: TextChunkId, at: BlockAt, { to, alone }: NestingMove) => {
      const held = heldOf(chunk);
      if (held) operation.drop(held.flow);
      const sent = held ? held.sent : at;
      hold(operation, Nesting.place(to, to.after, alone), sent && { at: sent, place: Nesting.placeOf(session, sent) });
    },
    remove: (operation: Operation, chunk: TextChunkId, at: BlockAt) => {
      const held = heldOf(chunk);
      if (held) operation.drop(held.flow);
      const sent = held ? held.sent : at;
      if (sent) operation.send(Nesting.remove(session, sent));
    },
    send: (chunk: TextChunkId) => {
      if (now?.placed.chunk === chunk) session.send(now.flow);
    },
    close: () => {
      if (now) session.send(now.flow);
    },
  };
};

type HeldText = ReturnType<typeof createHeldText>;

const HeldTextContext = createContext<HeldText | null>(null);

export const ProvideHeldText = (p: ParentProps<{ session: ClientSession }>) => {
  const outer = useContext(HeldTextContext);
  const own = outer ? undefined : createHeldText(p.session);
  onCleanup(() => own?.close());
  return <HeldTextContext value={outer ?? own ?? null}>{p.children}</HeldTextContext>;
};

export const useHeldText = (): HeldText => {
  const held = useContext(HeldTextContext);
  if (!held) throw new Error("useHeldText is used outside a BodyView");
  return held;
};
