import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { DerivedId } from "../id";
import type { LinkEnd } from "../model/Link";
import type { ReferentParent } from "../model/Referent";
import type { Span } from "../model/Piece";

/**
 * A question whose answer is IDs that no stream leads to, so a client can subscribe to their streams:
 *
 * - `linksOfChunk`: the links whose text source starts in a piece that `chunk` places.
 * - `linksFrom`, `linksTo`: the links from or to the referent `id`.
 * - `linksLabeled`: the links labeled with the relation `relation`.
 * - `referentsOf`: the referents whose parent is `workspace`, which leaves out comments.
 * - `workspacesOf`: the workspaces that `user` was granted a role on by name, each by the ID of the access it was created
 *   with. Only the user may ask.
 */
export type DiscoveryQuery
  = | { kind: "linksOfChunk"; chunk: string }
    | { kind: "linksFrom"; id: string }
    | { kind: "linksTo"; id: string }
    | { kind: "linksLabeled"; relation: string }
    | { kind: "referentsOf"; workspace: string }
    | { kind: "workspacesOf"; user: string };

/** The ID that `query` asks about. */
export const subjectOf = (query: DiscoveryQuery): string => {
  switch (query.kind) {
    case "linksOfChunk":
      return query.chunk;
    case "linksFrom":
    case "linksTo":
      return query.id;
    case "linksLabeled":
      return query.relation;
    case "referentsOf":
      return query.workspace;
    case "workspacesOf":
      return query.user;
  }
};

export type DiscoveryIndex = {
  /** Takes in a stored event; events that answer nothing are ignored. */
  apply: (event: StoredEvent) => void;
  /** The IDs that answer `query`, in the order they were first indexed. */
  answer: (query: DiscoveryQuery) => string[];
};

type LinkEntry = { source: LinkEnd; target: LinkEnd; relation: string | undefined; deleted: boolean };

/** Whether `access` is one that a workspace was created with, whose ID is derived from the workspace's. */
const isOfWorkspace = (access: string): boolean => DerivedId.sourceOf(access) !== undefined;

const kindOf = (stream: string): string => stream.slice(0, stream.indexOf(":"));
const idOf = (stream: string): string => stream.slice(stream.indexOf(":") + 1);

const add = (map: Map<string, Set<string>>, key: string, value: string) => {
  const set = map.get(key) ?? new Set<string>();
  set.add(value);
  map.set(key, set);
};

/**
 * Creates an empty discovery index. It is a server-side read model, owned by the one hub that feeds it, so it keeps
 * its maps in place instead of copying them for each event. A placed piece stays indexed under its text chunk after the
 * text is removed or moved out: a reader renders only what is visible, so a link that no longer shows is harmless.
 * @example
 *   const index = createDiscoveryIndex();
 *   for (const event of events) index.apply(event);
 *   index.answer({ kind: "linksOfChunk", chunk }); // the IDs of the links to render on `chunk`
 */
export const createDiscoveryIndex = (): DiscoveryIndex => {
  const piecesOfChunk = new Map<string, Set<string>>();
  const links = new Map<string, LinkEntry>();
  const referentsOf = new Map<string, Set<string>>();
  const referentParents = new Map<string, string>();
  const workspacesOf = new Map<string, Set<string>>();

  const place = (chunk: string, piece: string) => add(piecesOfChunk, chunk, piece);

  const apply = (event: StoredEvent) => {
    const id = idOf(event.stream);
    const payload = event.payload as Record<string, unknown>;
    switch (`${kindOf(event.stream)}.${event.kind}`) {
      case "textChunk.textWritten":
        place(id, (payload.piece as { id: string }).id);
        break;
      case "textChunk.rangePlaced":
        for (const span of payload.spans as Span[]) place(id, span.piece);
        break;
      case "link.created":
        links.set(id, {
          source: payload.source as LinkEnd,
          target: payload.target as LinkEnd,
          relation: payload.relation as string | undefined,
          deleted: false,
        });
        break;
      case "link.resourced":
      case "link.retargeted":
      case "link.relabeled":
      case "link.deleted": {
        const link = links.get(id);
        if (!link) break;
        if (event.kind === "resourced") link.source = payload.source as LinkEnd;
        if (event.kind === "retargeted") link.target = payload.target as LinkEnd;
        if (event.kind === "relabeled") link.relation = payload.relation as string | undefined;
        if (event.kind === "deleted") link.deleted = true;
        break;
      }
      case "referent.created": {
        const parent = payload.parent as ReferentParent;
        if (parent.kind !== "workspace") break;
        add(referentsOf, parent.id, id);
        referentParents.set(id, parent.id);
        break;
      }
      case "referent.promoted": {
        const parent = payload.parent as ReferentParent;
        add(referentsOf, parent.id, id);
        referentParents.set(id, parent.id);
        break;
      }
      case "referent.deleted": {
        const workspace = referentParents.get(id);
        if (workspace) referentsOf.get(workspace)?.delete(id);
        break;
      }
      case "access.created":
        if (isOfWorkspace(id)) add(workspacesOf, payload.owner as string, id);
        break;
      case "access.granted":
        if (isOfWorkspace(id)) add(workspacesOf, payload.user as string, id);
        break;
      case "access.revoked":
        workspacesOf.get(payload.user as string)?.delete(id);
        break;
    }
  };

  const linksWhere = (test: (link: LinkEntry) => boolean): string[] =>
    [...links].filter(([, link]) => !link.deleted && test(link)).map(([id]) => id);

  const answer = (query: DiscoveryQuery): string[] => {
    switch (query.kind) {
      case "linksOfChunk": {
        const pieces = piecesOfChunk.get(query.chunk);
        if (!pieces) return [];
        return linksWhere((link) => link.source.kind === "text" && pieces.has(link.source.start.piece));
      }
      case "linksFrom":
        return linksWhere((link) => link.source.kind !== "text" && link.source.id === query.id);
      case "linksTo":
        return linksWhere((link) => link.target.kind !== "text" && link.target.id === query.id);
      case "linksLabeled":
        return linksWhere((link) => link.relation === query.relation);
      case "referentsOf":
        return [...(referentsOf.get(query.workspace) ?? [])];
      case "workspacesOf":
        return [...(workspacesOf.get(query.user) ?? [])];
    }
  };

  return { apply, answer };
};
