import { createContext, createEffect, createMemo, onCleanup, useContext, type ParentProps } from "solid-js";

import type { DocumentState } from "@/core/domain/document/Document";
import type { DocumentId, ReferentId, SectionId } from "@/core/domain/id";
import type { DiscoveryQuery } from "@/core/domain/readModel/DiscoveryIndex";
import { streamOf, type Target } from "@/shared/core/es/runtime/Command";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import { shownThrough, type ClientSession } from "@/web/sync/ClientSession";

const SubscriptionContext = createContext<ClientSession>();

/** The client session whose streams the components below read; throws outside `SubscriptionProvider`. */
export const useSubscriptions = (): ClientSession => {
  const session = useContext(SubscriptionContext);
  if (!session) throw new Error("<SubscriptionProvider /> is not available");
  return session;
};

/**
 * Lets the components below ask `session` for the streams they show, with `useAggregates` and `useWatch`. A stream is
 * read while at least one component asks for it.
 * @example
 * ```tsx
 * <SubscriptionProvider session={session}>
 *   <SectionView session={session} section={section} />
 * </SubscriptionProvider>
 * ```
 */
export const SubscriptionProvider = (p: ParentProps<{ session: ClientSession }>) => (
  <SubscriptionContext value={p.session}>{p.children}</SubscriptionContext>
);

/**
 * Retains the streams of `targets` while the calling component lives. When `targets` changes, the new streams are
 * retained before the dropped ones are released, so a stream in both is never let go.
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

/** Retains the stream of `target`, when it is given, while the calling component lives. */
export const useAggregate = (target: () => Target | undefined): void => useAggregates(() => [target()]);

/**
 * Watches `query`, when it is given, while the calling component lives, and gives its answer: `undefined` until the
 * first answer arrives.
 */
export const useWatch = (query: () => DiscoveryQuery | undefined): (() => readonly string[] | undefined) => {
  const session = useSubscriptions();
  const revision = createRevision((listener) => session.subscribe(listener));
  const key = createMemo(() => {
    const current = query();
    return current ? JSON.stringify(current) : undefined;
  });
  createEffect(key, (current) => (current ? session.watch(JSON.parse(current) as DiscoveryQuery) : undefined));
  return createMemo(() => {
    revision();
    const current = key();
    return current ? session.answer(JSON.parse(current) as DiscoveryQuery) : undefined;
  });
};

/**
 * Watches every query of `queries` while the calling component lives, and gives the IDs of their answers, each once,
 * in the order of the queries: those answered so far. When `queries` changes, the new ones are watched before the
 * dropped ones are stopped.
 */
export const useWatches = (queries: () => readonly DiscoveryQuery[]): (() => readonly string[]) => {
  const session = useSubscriptions();
  const revision = createRevision((listener) => session.subscribe(listener));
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
    revision();
    const joined = keys();
    if (joined === "") return [];
    const ids = joined.split("\n").flatMap((key) => session.answer(JSON.parse(key) as DiscoveryQuery) ?? []);
    return [...new Set(ids)];
  });
};

/**
 * Reads the details of `referent` while the calling component lives: the links from it, the document they describe it
 * by, and that document's sections. `document` is `undefined` while the details are not known yet, or when there are
 * none; `known` tells the two apart, and holds once the document and every section of it have arrived, from the
 * cache too. `cached` holds while any of them is what the client kept, not yet caught up with the server. With
 * `through` giving `"read"` they are read through every layer, the client's rejected commands included, for what is only shown.
 */
export const useDetails = (referent: () => ReferentId | undefined, through: () => "view" | "read" = () => "view") => {
  const session = useSubscriptions();
  const views = () => (through() === "read" ? shownThrough(session) : session);
  const revision = createRevision((listener) => session.subscribe(listener));
  const query = (): DiscoveryQuery | undefined => {
    const id = referent();
    return id ? { kind: "linksFrom", id } : undefined;
  };
  const linkIds = useWatch(query);
  useAggregates(() => (linkIds() ?? []).map((id): Target => ({ kind: "link", id })));
  const links = createMemo(() => (revision(), Referents.linksOf(views(), linkIds() ?? [])));
  const document = createMemo((): DocumentId | undefined => Referents.detailsOf(links()));
  useAggregate(() => {
    const id = document();
    return id ? { kind: "document", id } : undefined;
  });
  const sections = createMemo((): readonly SectionId[] => {
    revision();
    const id = document();
    return id ? (views().view({ kind: "document", id }) as DocumentState | undefined)?.sections ?? [] : [];
  });
  useAggregates(() => sections().map((id): Target => ({ kind: "section", id })));
  const known = createMemo(() => {
    revision();
    const ids = linkIds();
    if (ids === undefined || links().length < ids.length) return false;
    const id = document();
    if (id === undefined) return true;
    if (views().view({ kind: "document", id }) === undefined) return false;
    return sections().every((section) => views().view({ kind: "section", id: section }) !== undefined);
  });
  const cached = createMemo(() => {
    revision();
    const current = query();
    if (current && session.answerOrigin(current)?.kind === "cache") return true;
    const id = document();
    const targets: Target[] = [
      ...(linkIds() ?? []).map((link): Target => ({ kind: "link", id: link })),
      ...(id ? [{ kind: "document", id } satisfies Target] : []),
      ...sections().map((section): Target => ({ kind: "section", id: section })),
    ];
    return targets.some((target) => session.read(target)?.origin.kind === "cache");
  });
  return { links, document, sections, known, cached, views };
};
