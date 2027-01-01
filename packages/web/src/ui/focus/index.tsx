import { createContext, createEffect, createMemo, onSettled, useContext, type Accessor, type ParentProps } from "solid-js";

import { createCaret, type Caret } from "./createCaret";
import { createFocusTree, type FocusScope, type FocusScopeKind, type FocusTree } from "./createFocusTree";
import { listenFocus } from "./listenFocus";
import { canEnter } from "./partsOf";

export { inPlaceOfCaretAttribute } from "./createCaret";
export { createFocusTree } from "./createFocusTree";

/** Provided by `FocusProvider`; a tree of one's own is told of the focus by `moveTo` alone. */
export const FocusTreeContext = createContext<FocusTree | null>(null);

const CaretContext = createContext<Caret | null>(null);

const FocusScopeContext = createContext<FocusScope | null>(null);

/** The innermost one around. */
export const useFocusScope = () => useContext(FocusScopeContext);

/** Throws outside a FocusProvider. */
export const useFocusTree = (): FocusTree => {
  const tree = useContext(FocusTreeContext);
  if (!tree) throw new Error("<FocusProvider /> is not available");
  return tree;
};

/** Follows the focus of the page, and has the keys lead into the popovers and back, as `listenFocus` tells. */
export const FocusProvider = (p: ParentProps) => {
  const tree = createFocusTree<HTMLElement>();
  const caret = createCaret();
  onSettled(() => listenFocus(tree, caret));
  return (
    <FocusTreeContext value={tree}>
      <CaretContext value={caret}>{p.children}</CaretContext>
    </FocusTreeContext>
  );
};

/**
 * In the scope around it. `element` may be left out for a group. The scopes of the children go under it by
 * `<FocusScopeProvider scope={scope}>`.
 */
export const createFocusScope = (kind: FocusScopeKind, element?: Accessor<HTMLElement | undefined>): FocusScope => {
  const tree = useFocusTree();
  const scope: FocusScope = { kind, parent: useContext(FocusScopeContext) ?? undefined };
  if (element) createEffect(element, (own) => (own ? tree.attach(scope, own) : undefined));
  return scope;
};

/** The popover that Ctrl+. leads into next, unless it has the focus already. */
export const useNextPopover = (): Accessor<FocusScope | undefined> => {
  const tree = useFocusTree();
  return createMemo(() => {
    const next = tree.nextPopover(canEnter);
    return next && !tree.within(next.scope) ? next.scope : undefined;
  });
};

/** Whether Ctrl+. leads into a popover of `region` next, or came from one, from the popover that has the focus. */
export const useBeside = (region: FocusScope | null): Accessor<boolean> => {
  const tree = useFocusTree();
  return createMemo(() => [tree.nextPopover(canEnter), tree.previousPopover(canEnter)].some((each) => each && each.scope.parent === region));
};

/** Where in the window Ctrl+. leads back to, while the last popover has the focus. */
export const useWayBack = (): Accessor<{ x: number; y: number } | undefined> => {
  const tree = useFocusTree();
  const caret = useContext(CaretContext);
  return () => {
    // Read first, as it is what has the rest followed.
    const next = tree.nextPopover(canEnter);
    const origin = tree.origin();
    return !next && tree.popover() && origin?.isConnected ? caret?.placeIn(origin) : undefined;
  };
};

export const FocusScopeProvider = (p: ParentProps<{ scope: FocusScope }>) => (
  <FocusScopeContext value={p.scope}>{p.children}</FocusScopeContext>
);
