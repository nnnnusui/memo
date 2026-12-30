import { createContext, createEffect, createMemo, onSettled, useContext, type Accessor, type ParentProps } from "solid-js";

import { createFocusTree, type FocusScope, type FocusScopeKind, type FocusTree } from "./createFocusTree";
import { listenFocus } from "./listenFocus";
import { canEnter } from "./partsOf";

export { createFocusTree } from "./createFocusTree";

/** Provided by `FocusProvider`; a tree of one's own is told of the focus by `moveTo` alone. */
export const FocusTreeContext = createContext<FocusTree | null>(null);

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
  onSettled(() => listenFocus(tree));
  return <FocusTreeContext value={tree}>{p.children}</FocusTreeContext>;
};

/**
 * In the scope around it. `element` is left out for a group. The scopes of the children go under it by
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

export const FocusScopeProvider = (p: ParentProps<{ scope: FocusScope }>) => (
  <FocusScopeContext value={p.scope}>{p.children}</FocusScopeContext>
);
