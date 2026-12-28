import { createContext, createEffect, onCleanup, untrack, useContext, type ParentProps } from "solid-js";

import { WebLog } from "@/web/logger";

import { checkIdSegment, createIdScope, type IdScope } from "./createIdScope";

const logger = WebLog.getLogger(["id"]);

const warnDuplicate = (id: string, scope: string) => logger.warn("The id {id} is used twice in {scope}", { id, scope: scope || "the root" });
// `null` rather than `undefined`, which Solid takes for no default and throws for outside a provider.
const IdContext = createContext<IdScope | null>(null);

const claimId = (segments: readonly string[]) => {
  const scope = useContext(IdContext);
  if (!scope) return createIdScope(undefined, warnDuplicate).resolve(...segments);
  const claim = scope.claim(...segments);
  onCleanup(claim.release);
  return claim.id;
};

/**
 * Under the enclosing `<Id>` scopes, or `id` itself outside them. Claims the ID, warning when the scope has it claimed
 * already while mounted. `id` is read once, and is lower snake_case.
 * @example
 *   useId("aiueo"); // "parent-aiueo" under <Id id="parent">
 */
export const useId = (id: string) => claimId([id]);

/**
 * For an ID that may be missing, such as an optional prop. It is read once, and changing it while mounted throws, as
 * what is keyed by it would be left behind.
 * @example
 *   useIdDeclared(() => p.id) ?? fallback;
 */
export const useIdDeclared = (id: () => string | undefined) => {
  const declared = untrack(id);
  createEffect(id, (next) => {
    if (next !== declared) throw new Error(`The id "${declared}" cannot change while mounted to "${next}"; remount instead`);
  });
  return declared === undefined ? undefined : useId(declared);
};

/** `segments` are read once. */
const IdScopeProvider = (p: ParentProps<{ segments: readonly string[] }>) => {
  const prefix = claimId(untrack(() => p.segments));
  return <IdContext value={createIdScope(prefix, warnDuplicate)}>{p.children}</IdContext>;
};

/**
 * Adds a segment to the ids declared under it, claiming it in the enclosing scope, so that the ids follow the logical
 * structure, and what is keyed by an id, such as a saved size, stays apart from the same part elsewhere:
 * ```tsx
 * <Id id="notebook">
 *   <Resizable id="side" /> {/* notebook-side *\/}
 *   <Id id="lists">
 *     <Resizable id="memos" /> {/* notebook-lists-memos *\/}
 *   </Id>
 * </Id>
 * ```
 * The id is read once.
 */
export const Id = (p: ParentProps<{ id: string }>) => <IdScopeProvider segments={[p.id]}>{p.children}</IdScopeProvider>;

/**
 * An `<Id>` of a fixed ID. `getId` claims nothing, and has to be called in the component that renders the scope, not
 * under it, where the segment would be added twice.
 * @example
 *   const NextId = createId("next_id");
 *   <NextId>…</NextId>; // <Id id="next_id">
 *   <NextId id="aiueo">…</NextId>; // `next_id-aiueo`, claimed as one ID, so that siblings may differ by it
 *   NextId.getId("test"); // "next_id-test"
 */
export const createId = (id: string) => {
  checkIdSegment(id);
  const Component = (p: ParentProps<{ id?: string }>) => (
    <IdScopeProvider segments={p.id === undefined ? [id] : [id, p.id]}>{p.children}</IdScopeProvider>
  );
  return Object.assign(Component, {
    getId: (sub?: string) => {
      const scope = useContext(IdContext) ?? createIdScope(undefined, warnDuplicate);
      return sub === undefined ? scope.resolve(id) : scope.resolve(id, sub);
    },
  });
};
