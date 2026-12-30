import { targetOf } from "@/shared/core/es/runtime/Command";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { DerivedId } from "../id";
import type { LinkEnd } from "../model/Link";
import type { ReferentParent } from "../model/Referent";
import type { Span } from "../model/Piece";

/**
 * - `linksOfChunk`: the links whose text source starts in a piece that `chunk` places.
 * - `referentsOf`: the referents whose parent is `workspace`, which leaves out comments.
 * - `workspacesOf`: the workspaces that `user` was granted a role on by name, each by the ID of the access it was
 *   created with. Only the user may ask.
 */
export type DiscoveryQuery
  = | { kind: "linksOfChunk"; chunk: string }
    | { kind: "linksFrom"; id: string }
    | { kind: "linksTo"; id: string }
    | { kind: "linksLabeled"; relation: string }
    | { kind: "referentsOf"; workspace: string }
    | { kind: "workspacesOf"; user: string };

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
  apply: (event: StoredEvent) => void;
  answer: (query: DiscoveryQuery) => string[];
  /** What `linksOfChunk` answers or ever answered, those deleted since included. */
  linksEverOf: (chunk: string) => string[];
};

/** `starts` are the pieces that its text source starts in or ever did. */
type LinkEntry = { starts: Set<string>; source: LinkEnd; target: LinkEnd; relation: string | undefined; deleted: boolean };

const isOfWorkspace = (access: string): boolean => DerivedId.sourceOf(access) !== undefined;

const add = (map: Map<string, Set<string>>, key: string, value: string) => {
  const set = map.get(key) ?? new Set<string>();
  set.add(value);
  map.set(key, set);
};

const startsOf = (source: LinkEnd): string[] => (source.kind === "text" ? [source.start.piece] : []);

/**
 * A placed piece stays indexed under its text chunk after the text is removed or moved out: a reader renders only what
 * is visible, so a link that no longer shows is harmless.
 */
export const createDiscoveryIndex = (): DiscoveryIndex => {
  const piecesOfChunk = new Map<string, Set<string>>();
  const links = new Map<string, LinkEntry>();
  const referentsOf = new Map<string, Set<string>>();
  const referentParents = new Map<string, string>();
  const workspacesOf = new Map<string, Set<string>>();

  const place = (chunk: string, piece: string) => add(piecesOfChunk, chunk, piece);

  const apply = (event: StoredEvent) => {
    const { kind, id } = targetOf(event.stream);
    const payload = event.payload as Record<string, unknown>;
    switch (`${kind}.${event.kind}`) {
      case "textChunk.textWritten":
        place(id, (payload.piece as { id: string }).id);
        break;
      case "textChunk.rangePlaced":
        for (const span of payload.spans as Span[]) place(id, span.piece);
        break;
      case "link.created":
        links.set(id, {
          starts: new Set(startsOf(payload.source as LinkEnd)),
          source: payload.source as LinkEnd,
          target: payload.target as LinkEnd,
          relation: payload.relation as string | undefined,
          deleted: false,
        });
        break;
      case "link.resourced":
      case "link.retargeted":
      case "link.relabeled":
      case "link.deleted":
      case "link.restored": {
        const link = links.get(id);
        if (!link) break;
        if (event.kind === "resourced") {
          link.source = payload.source as LinkEnd;
          for (const piece of startsOf(link.source)) link.starts.add(piece);
        }
        if (event.kind === "retargeted") link.target = payload.target as LinkEnd;
        if (event.kind === "relabeled") link.relation = payload.relation as string | undefined;
        if (event.kind === "deleted" || event.kind === "restored") link.deleted = event.kind === "deleted";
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
      case "referent.restored": {
        const workspace = referentParents.get(id);
        if (workspace) add(referentsOf, workspace, id);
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

  const linksEverOf = (chunk: string): string[] => {
    const pieces = piecesOfChunk.get(chunk);
    return pieces ? [...links].filter(([, { starts }]) => [...starts].some((piece) => pieces.has(piece))).map(([id]) => id) : [];
  };

  return { apply, answer, linksEverOf };
};
