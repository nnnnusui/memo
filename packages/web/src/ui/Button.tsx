import { createStore, omit, ParentProps } from "solid-js";

import { chainDomEventHandler } from "@/web/fn/chainDomEventHandler";
import { Polymorphic, PolymorphicAs, PolymorphicProps } from "./render/Polymorphic";

/**
 * A button that calls `onApply` on a click, and on Enter or Space released after being pressed on it, so a key held
 * since before it was focused does not apply it. Events do not reach the elements around it unless `propagate`.
 * Rendered as a `<button type="button">` unless `as` says otherwise.
 * @example
 * ```tsx
 * <Button aria-label="閉じる" onApply={close}><Icon icon="mdi:close" /></Button>
 * ```
 */
export const Button = <As extends PolymorphicAs>(p: PolymorphicProps<As, ParentProps<{
  onApply: () => void;
  propagate?: boolean;
}>>) => {
  const wrappedProps = omit(p, "as", "onApply", "propagate");

  const [state, setState] = createStore({
    keyDownedMap: {} as Record<string, boolean>,
  });

  const onClick = chainDomEventHandler((e: MouseEvent) => {
    if (!p.propagate) e.stopPropagation();
    p.onApply();
  }, [() => wrappedProps.onClick]);

  const onKeyDown = chainDomEventHandler((e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      if (!p.propagate) e.stopPropagation();
      e.preventDefault();
    }
    if (e.repeat) return;
    setState((state) => { state.keyDownedMap[e.key] = true; });
  }, [() => wrappedProps.onKeyDown]);

  const onKeyUp = chainDomEventHandler((e: KeyboardEvent) => {
    if (e.repeat) return;
    if (!state.keyDownedMap[e.key]) return;
    if (e.key === "Enter" || e.key === " ") {
      if (!p.propagate) e.stopPropagation();
      e.preventDefault();
      p.onApply();
    }
    setState((state) => { state.keyDownedMap[e.key] = false; });
  }, [() => wrappedProps.onKeyUp]);

  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "button"}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      type="button"
    />
  );
};
