import { Actor } from "@/shared/core/es/Actor";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { event, resetVersions } from "@/core/domain/readModel/eventFixture";

import { AccessIndex } from "./AccessIndex";

export { event };

/** Events and a sample scope tree for the specs of access control. */

export const indexOf = (events: readonly StoredEvent[]) => events.reduce(AccessIndex.apply, AccessIndex.empty);

/**
 * A workspace `w` that alice owns, where bob is a commenter, with a memo `m` whose text is the document `d` and its
 * text chunk `s`. Bob comments on `d`: the comment `c`, its details `cd` with the text chunk `cs`, and the link `l` from the
 * text of `s` to `c`.
 */
export const sampleIndex = () => {
  resetVersions();
  const bob = Actor.user("bob");
  return indexOf([
    event("workspace:w", "created", { id: "w", name: "W" }),
    event("access:w", "opened", { scope: "w", owner: "alice" }),
    event("access:w", "granted", { user: "bob", role: "commenter" }),
    event("referent:m", "created", { id: "m", kind: "memo", label: "D", parent: { kind: "workspace", id: "w" }, details: "d" }),
    event("document:d", "created", { id: "d", parent: { kind: "referent", id: "m" } }),
    event("textChunk:s", "created", { id: "s", document: "d" }),
    event("textChunk:s", "textWritten", { piece: { id: "p", text: "ES" }, after: null }),
    event("referent:c", "created", {
      id: "c", kind: "comment", label: "ES", parent: { kind: "document", id: "d" }, details: "cd",
    }, bob),
    event("document:cd", "created", { id: "cd", parent: { kind: "referent", id: "c" } }, bob),
    event("textChunk:cs", "created", { id: "cs", document: "cd" }, bob),
    event("link:l", "created", {
      id: "l",
      kind: "refersTo",
      source: { kind: "text", chunk: "s", start: { piece: "p", offset: 0 }, end: { piece: "p", offset: 1 } },
      target: { kind: "referent", id: "c" },
    }, bob),
  ]);
};
