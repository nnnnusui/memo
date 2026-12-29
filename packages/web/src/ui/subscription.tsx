import { createContext, createEffect, createMemo, onCleanup, useContext, type ParentProps } from "solid-js";

import { Blocks, type DocumentState } from "@/core/domain/model/Document";
import { Details, type DocumentId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import { streamOf, type Target } from "@/shared/core/es/runtime/Command";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { shownThrough, type ClientSession } from "@/web/sync/ClientSession";

const SubscriptionContext = createContext<ClientSession>();

/** Throws outside a `SubscriptionProvider`. */
export const useSubscriptions = (): ClientSession => {
  const session = useContext(SubscriptionContext);
  if (!session) throw new Error("<SubscriptionProvider /> is not available");
  return session;
};

/**
 * A stream is read while at least one component below asks for it, with `useAggregates` or `useWatch`.
 * @example
 *   <SubscriptionProvider session={session}>
 *     <TextChunkView session={session} chunk={chunk} />
 *   </SubscriptionProvider>
 */
export const SubscriptionProvider = (p: ParentProps<{ session: ClientSession }>) => (
  <SubscriptionContext value={p.session}>{p.children}</SubscriptionContext>
);

/**
 * While the calling component lives. When `targets` changes, the new streams are retained before the dropped ones are
 * released, so that a stream in both is never let go.
 */
export const useAggregates = (targets: () => readonly (Target | undefined)[]): void => {
  const session = useSubscriptions();
  const held = new Map<string, () => void>();
  createEffect(
    () => targets().filter((target) => target !== undefined),
    (list) => {
      const next = new Map(list.map((target) => [streamOf(target), target]));
      for (const [stream, target] of next) if (!held.has(stream)) held.set(stream, session.retain(target));
      for (const [stream, release] of held) {
        if (next.has(stream)) continue;
        release();
        held.delete(stream);
      }
    },
  );
  onCleanup(() => {
    for (const release of held.values()) release();
    held.clear();
  });
};

export const useAggregate = (target: () => Target | undefined): void => useAggregates(() => [target()]);

/** While the calling component lives. `undefined` until the first answer arrives. */
export const useWatch = (query: () => DiscoveryQuery | undefined): (() => readonly string[] | undefined) => {
  const session = useSubscriptions();
  const changeCount = createChangeCount((listener) => session.subscribe(listener));
  const key = createMemo(() => {
    const current = query();
    return current ? JSON.stringify(current) : undefined;
  });
  createEffect(key, (current) => (current ? session.watch(JSON.parse(current) as DiscoveryQuery) : undefined));
  return createMemo(() => {
    changeCount();
    const current = key();
    return current ? session.answer(JSON.parse(current) as DiscoveryQuery) : undefined;
  });
};

/**
 * The IDs of the answers so far, each once, in the order of the queries. When `queries` changes, the new ones are
 * watched before the dropped ones are stopped.
 */
export const useWatches = (queries: () => readonly DiscoveryQuery[]): (() => readonly string[]) => {
  const session = useSubscriptions();
  const changeCount = createChangeCount((listener) => session.subscribe(listener));
  const keys = createMemo(() => [...new Set(queries().map((query) => JSON.stringify(query)))].join("\n"));
  const held = new Map<string, () => void>();
  createEffect(keys, (joined) => {
    const next = new Set(joined === "" ? [] : joined.split("\n"));
    for (const key of next) if (!held.has(key)) held.set(key, session.watch(JSON.parse(key) as DiscoveryQuery));
    for (const [key, stop] of held) {
      if (next.has(key)) continue;
      stop();
      held.delete(key);
    }
  });
  onCleanup(() => {
    for (const stop of held.values()) stop();
    held.clear();
  });
  return createMemo(() => {
    changeCount();
    const joined = keys();
    if (joined === "") return [];
    const ids = joined.split("\n").flatMap((key) => session.answer(JSON.parse(key) as DiscoveryQuery) ?? []);
    return [...new Set(ids)];
  });
};

/**
 * `document` is `undefined` while the details are not known yet, or when there are none; `known` tells the two apart,
 * and holds once the referent, the document and every text chunk of it have arrived, from the cache too. `cached` holds
 * while any of them is not yet caught up with the server. `"read"` is for what is only shown, as it includes the
 * client's rejected commands.
 */
export const useDetails = (referent: () => ReferentId | undefined, through: () => "view" | "read" = () => "view") => {
  const session = useSubscriptions();
  const views = () => (through() === "read" ? shownThrough(session) : session);
  const changeCount = createChangeCount((listener) => session.subscribe(listener));
  const referentTarget = (): Target | undefined => {
    const id = referent();
    return id ? { kind: "referent", id } : undefined;
  };
  useAggregate(referentTarget);
  const document = createMemo((): DocumentId | undefined => {
    changeCount();
    const target = referentTarget();
    return target && views().view(target) !== undefined ? Details.of(target.id as ReferentId) : undefined;
  });
  useAggregate(() => {
    const id = document();
    return id ? { kind: "document", id } : undefined;
  });
  const chunks = createMemo((): readonly TextChunkId[] => {
    changeCount();
    const id = document();
    const state = id ? (views().view({ kind: "document", id }) as DocumentState | undefined) : undefined;
    return state ? Blocks.chunksOf(state.blocks) : [];
  });
  useAggregates(() => chunks().map((id): Target => ({ kind: "textChunk", id })));
  const known = createMemo(() => {
    changeCount();
    const target = referentTarget();
    if (!target || views().view(target) === undefined) return false;
    const id = document();
    if (id === undefined) return true;
    if (views().view({ kind: "document", id }) === undefined) return false;
    return chunks().every((chunk) => views().view({ kind: "textChunk", id: chunk }) !== undefined);
  });
  const cached = createMemo(() => {
    changeCount();
    const id = document();
    const target = referentTarget();
    const targets: Target[] = [
      ...(target ? [target] : []),
      ...(id ? [{ kind: "document", id } satisfies Target] : []),
      ...chunks().map((chunk): Target => ({ kind: "textChunk", id: chunk })),
    ];
    return targets.some((it) => session.read(it)?.origin.kind === "cache");
  });
  return { document, chunks, known, cached, views };
};
