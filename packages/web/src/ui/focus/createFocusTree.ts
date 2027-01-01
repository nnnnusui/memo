import { createSignal } from "solid-js";

/**
 * - `region`: a part of the page that has popovers of its own, such as a block.
 * - `container`: a region that holds regions, such as a section.
 * - `popover`: what opens beside a part of the page.
 * - `group`: has no popovers of its own, and holds the focus while a scope in it, or its element if it has one, does.
 */
export type FocusScopeKind = "region" | "container" | "popover" | "group";

/** `parent` is what it belongs to, wherever its element is on the page. */
export type FocusScope = { readonly kind: FocusScopeKind; readonly parent: FocusScope | undefined };

/**
 * A popover that a region opens only as it is asked for. `guide` names it, and is `undefined` while there is none.
 * `open` has it open once it returns, and gives what lets go of it, for once the focus is in it.
 */
export type PopoverOffer = { guide: () => string | undefined; open: () => () => void };

/** Of an element, what the tree reads. */
type Node<E> = { readonly parentElement: E | null };

const pathOf = (scope: FocusScope | undefined): FocusScope[] => (scope ? [scope, ...pathOf(scope.parent)] : []);

const isRegion = ({ kind }: FocusScope) => kind === "region" || kind === "container";

const regionOf = (scope: FocusScope | undefined): FocusScope | undefined => pathOf(scope).find(isRegion);

/**
 * Where the focus is in the structure of the parts rather than of the page: a popover is at the end of the page, but in
 * the part that opens it. It is told of the focus by `moveTo`, and reads none by itself.
 * @example
 *   const tree = createFocusTree<HTMLElement>();
 *   const block: FocusScope = { kind: "region", parent: undefined };
 *   const toolbar: FocusScope = { kind: "popover", parent: block };
 *   tree.attach(block, blockElement);
 *   tree.attach(toolbar, toolbarElement);
 *   tree.moveTo(toolbarElement);
 *   tree.holds(block); // true
 */
export const createFocusTree = <E extends Node<E>>() => {
  /** In the order attached. */
  const elements = new Map<FocusScope, E>();
  const offers = new Map<FocusScope, PopoverOffer>();
  // Beside the signal, as a signal gives a value just written only after the next flush.
  let now: FocusScope | undefined;
  const [current, setCurrent] = createSignal<FocusScope | undefined>(undefined, { ownedWrite: true });
  /** Where the focus is or was last. */
  const [latest, setLatest] = createSignal<FocusScope | undefined>(undefined, { ownedWrite: true });
  /** Changes with `elements`. */
  const [attached, setAttached] = createSignal(0, { ownedWrite: true });
  let origin: E | undefined;
  /** The region that the focus is in, or came from into a popover of it or of a region around it. */
  let homeNow: FocusScope | undefined;
  const [home, setHome] = createSignal<FocusScope | undefined>(undefined, { ownedWrite: true });

  const goHome = (region: FocusScope | undefined) => {
    homeNow = region;
    setHome(() => region);
  };

  const set = (scope: FocusScope | undefined) => {
    now = scope;
    setCurrent(() => scope);
  };

  const scopeOf = (element: E): FocusScope | undefined => {
    const scopes = new Map([...elements].map(([scope, own]) => [own, scope]));
    for (let each: E | null = element; each; each = each.parentElement) {
      const scope = scopes.get(each);
      if (scope) return scope;
    }
    return undefined;
  };

  const popoverNow = () => pathOf(now).find(({ kind }) => kind === "popover");

  /**
   * Of the open ones that `canEnter`, those of the innermost region that holds the focus first, then of the one around
   * it; the latest first in each.
   */
  const popoversInOrder = (canEnter: (popover: E) => boolean): { scope: FocusScope; element: E }[] => {
    // What it is made of is not signals, so these have it followed.
    void [attached(), home(), current()];
    const regions = [...pathOf(homeNow).filter(isRegion), undefined];
    const distance = (scope: FocusScope) => regions.findIndex((region) => region === undefined || pathOf(scope).includes(region));
    return [...elements].map(([scope, element]) => ({ scope, element }))
      .filter(({ scope, element }) => scope.kind === "popover" && canEnter(element)).reverse()
      .sort((a, b) => distance(a.scope) - distance(b.scope));
  };

  const popoverBy = (canEnter: (popover: E) => boolean, by: 1 | -1) => {
    const popovers = popoversInOrder(canEnter);
    const now = popoverNow();
    return popovers[now ? popovers.findIndex(({ scope }) => scope === now) + by : 0];
  };

  return {
    /** Returns the release. */
    attach: (scope: FocusScope, element: E) => {
      elements.set(scope, element);
      setAttached((count) => count + 1);
      return () => {
        elements.delete(scope);
        setAttached((count) => count + 1);
        if (now === scope) set(undefined);
      };
    },
    /** Returns the release. */
    offer: (region: FocusScope, offer: PopoverOffer) => {
      offers.set(region, offer);
      return () => {
        offers.delete(region);
      };
    },
    /** That of the innermost region that has the focus itself, rather than in a popover. */
    offered: (): PopoverOffer | undefined => {
      if (popoverNow()) return undefined;
      return pathOf(now).map((scope) => offers.get(scope)).find((offer) => offer?.guide() !== undefined);
    },
    /** `null` when nothing has the focus. */
    moveTo: (element: E | null) => {
      const scope = element ? scopeOf(element) : undefined;
      const popover = pathOf(scope).find(({ kind }) => kind === "popover");
      const region = regionOf(scope);
      if (element && !popover) origin = element;
      if (!popover || (region && !pathOf(homeNow).includes(region))) goHome(region);
      set(scope);
      if (element) setLatest(() => scope);
    },
    /**
     * Whether the focus is in the region, or came from there into a popover of it or of a region around it: moving from
     * a text into the toolbar of its section leaves the text holding it.
     */
    holds: (region: FocusScope) => pathOf(home()).includes(region),
    /** Whether the focus is in `region` itself or in a popover of it, rather than in a region inside it. */
    at: (region: FocusScope) => regionOf(current()) === region,
    /** The innermost container that the focus is in, or in a popover of. */
    container: () => pathOf(current()).find(({ kind }) => kind === "container"),
    /** Whether the focus is in `scope`, or in what belongs to it. */
    within: (scope: FocusScope) => pathOf(current()).includes(scope),
    /** As `within`, or while nothing has the focus, whether it was there last, such as in what an action took away. */
    lastWithin: (scope: FocusScope) => pathOf(latest()).includes(scope),
    /** The popover that has the focus now. */
    popover: () => {
      const scope = popoverNow();
      return scope && elements.get(scope);
    },
    /**
     * The one that comes after the popover that has the focus, or else the first, in the order of `popoversInOrder`.
     * `undefined` after the last.
     */
    nextPopover: (canEnter: (popover: E) => boolean) => popoverBy(canEnter, 1),
    /** The one that comes before the popover that has the focus. `undefined` before the first, and outside every popover. */
    previousPopover: (canEnter: (popover: E) => boolean) => (popoverNow() ? popoverBy(canEnter, -1) : undefined),
    /** What had the focus last outside every popover. */
    origin: () => origin,
  };
};

export type FocusTree = ReturnType<typeof createFocusTree<HTMLElement>>;
