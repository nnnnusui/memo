import { createContext, useContext } from "solid-js";

import type { Direction } from "@/web/notes/UndoPlan";
import type { ClientSession } from "@/web/sync/ClientSession";

import type { OpenPlan } from "./createOpenPlan";
import type { Undo } from "./createUndoStacks";

export const undoGuide = { back: "元に戻す", forward: "やり直す" } as const satisfies Record<Direction, string>;

export const applyGuide = (direction: Direction, count: number): string => `${count} 件の ${direction === "back" ? "undo" : "redo"} を適用`;

type UndoContextValue = {
  flows: Undo;
  allowed: () => boolean;
  open: OpenPlan;
  /** Opens a plan, or has the open one go one operation further or back. */
  go: (direction: Direction) => void;
  /** Applies the open plan, with the caret going to what it changed. */
  confirm: () => void;
  /** Drops the open plan, with the caret going back to where it was. */
  drop: () => void;
};

export const UndoContext = createContext<UndoContextValue | null>(null);

/** That of the outermost body around. `null` where nothing can be undone. */
export const useUndo = () => useContext(UndoContext);

/** Where an operation is sent, so that it can be taken back in the outermost body around, if any. */
export const useFlows = (session: ClientSession): Pick<ClientSession, "submitFlow" | "hold" | "drop"> => useUndo()?.flows ?? session;
