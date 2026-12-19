import { createContext, createEffect, onCleanup, untrack, useContext, type ParentProps } from "solid-js";

import { WebLog } from "@/web/logger";

import { checkIdSegment, createIdScope, type IdScope } from "./createIdScope";

const logger = WebLog.getLogger(["id"]);

const warnDuplicate = (id: string, scope: string) => logger.warn("The id {id} is used twice in {scope}", { id, scope: scope || "the root" });
// `null` rather than `undefined`, which Solid takes for no default and throws for outside a provider.
const IdContext = createContext<IdScope | null>(null);

/** The full id of the segments in the enclosing scope, claimed there while mounted. */
const claimId = (segments: readonly string[]) => {
  const scope = useContext(IdContext);
  if (!scope) return createIdScope(undefined, warnDuplicate).resolve(...segments);
  const claim = scope.claim(...segments);
  onCleanup(claim.release);
  return claim.id;
};

/**
 * The full id of `id` under the enclosing `<Id>` scopes, its segments joined with `-` (`useId("aiueo")` is
 * `"parent-aiueo"` under `<Id id="parent">`), or `id` itself outside them; ids are lower snake_case. Claims it,
 * warning when the scope has it claimed already while mounted. The id is read once.
 */
export const useId = (id: string) => claimId([id]);

/**
 * `useId` of a declared id that may be missing, e.g. an optional prop: `useIdDeclared(() => p.id) ?? fallback`.
 * The id is read once, and changing it while mounted throws, as what is keyed by it would be left behind.
 */
export const useIdDeclared = (id: () => string | undefined) => {
  const declared = untrack(id);
  createEffect(id, (next) => {
    if (next !== declared) throw new Error(`The id "${declared}" cannot change while mounted to "${next}"; remount instead`);
  });
  return declared === undefined ? undefined : useId(declared);
};

/** A scope of the segments under the enclosing one; read once. */
const IdScopeProvider = (p: ParentProps<{ segments: readonly string[] }>) => {
  const prefix = claimId(untrack(() => p.segments));
  return <IdContext value={createIdScope(prefix, warnDuplicate)}>{p.children}</IdContext>;
};

/**
 * Adds a segment to the ids declared under it, claiming it in the enclosing scope, so that the ids follow the logical
 * structure, and what is keyed by an id, such as a saved size, stays apart from the same part elsewhere. Ported from
 * legacity_util `shared-web`:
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
 * An `<Id>` of a fixed id: `<NextId>` is `<Id id="next_id">` for `const NextId = createId("next_id")`, and
 * `<NextId id="aiueo">` adds `aiueo` under it (`next_id-aiueo`), claimed as one id so that siblings may differ by it.
 * `NextId.getId()` is the full id `next_id` has in the caller's scope, and `NextId.getId("test")` that of `test` under
 * it (`next_id-test`), without claiming them, e.g. for what is declared under it. Call it where hooks are called, in
 * the component that renders `<NextId>`: under it, the scope is `next_id`'s own and the segment would be added twice.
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
