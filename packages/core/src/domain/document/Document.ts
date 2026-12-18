import { DomainEntity } from "@/shared/core/es/DomainEntity";

import type { DocumentId, ReferentId, SectionId } from "../id";

/**
 * A document: a title and the order of its sections. Section text lives in each section aggregate, so a reader loads
 * this order first and then only the sections in view.
 */
export type DocumentState = {
  id: DocumentId;
  title: string;
  parent: DocumentParent;
  sections: readonly SectionId[];
};

/**
 * What a document belongs to: the referent its text describes. Every document is the details of a referent, a memo's
 * included, so a workspace holds documents through its referents.
 */
export type DocumentParent = { kind: "referent"; id: ReferentId };

type CreatePayload = { id: DocumentId; title: string; parent: DocumentParent };

export type DocumentError
  = | { kind: "sectionNotFound"; section: SectionId }
    | { kind: "sectionAlreadyAdded"; section: SectionId };

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<CreatePayload, DocumentState>(({ event }) => ({ ...event.payload, sections: [] })),
}))((define) => ({
  create: define.handle<CreatePayload, ["created"]>()(({ command }) => ({
    ok: true,
    events: [{ kind: "created", payload: command.payload }],
  })),
}));

/** `sections` with `section` inserted right after `after`, or at the start when `after` is `null`. */
const insertAfter = (sections: readonly SectionId[], section: SectionId, after: SectionId | null): SectionId[] => {
  const index = after === null ? 0 : sections.indexOf(after) + 1;
  return [...sections.slice(0, index), section, ...sections.slice(index)];
};

const Present = DomainEntity.on<DocumentState>()(({ apply }) => ({
  retitled: apply<{ title: string }>(({ state, event }) => ({ ...state, title: event.payload.title })),
  sectionAdded: apply<{ section: SectionId; after: SectionId | null }>(({ state, event }) => ({
    ...state,
    sections: insertAfter(state.sections, event.payload.section, event.payload.after),
  })),
  sectionMoved: apply<{ section: SectionId; after: SectionId | null }>(({ state, event }) => ({
    ...state,
    sections: insertAfter(
      state.sections.filter((id) => id !== event.payload.section),
      event.payload.section,
      event.payload.after,
    ),
  })),
  sectionRemoved: apply<{ section: SectionId }>(({ state, event }) => ({
    ...state,
    sections: state.sections.filter((id) => id !== event.payload.section),
  })),
}))((define) => {
  const missing = (state: DocumentState, ...ids: (SectionId | null)[]): DocumentError | undefined => {
    const id = ids.find((it) => it !== null && !state.sections.includes(it));
    return id ? { kind: "sectionNotFound", section: id } : undefined;
  };
  return {
    retitle: define.handle<{ title: string }, ["retitled"]>()(({ command }) => ({
      ok: true,
      events: [{ kind: "retitled", payload: command.payload }],
    })),
    addSection: define.handle<{ section: SectionId; after: SectionId | null }, ["sectionAdded"]>()<DocumentError>(
      ({ state, command }) => {
        const { section, after } = command.payload;
        if (state.sections.includes(section)) return { ok: false, error: { kind: "sectionAlreadyAdded", section } };
        const error = missing(state, after);
        if (error) return { ok: false, error };
        return { ok: true, events: [{ kind: "sectionAdded", payload: command.payload }] };
      },
    ),
    moveSection: define.handle<{ section: SectionId; after: SectionId | null }, ["sectionMoved"]>()<DocumentError>(
      ({ state, command }) => {
        const error = missing(state, command.payload.section, command.payload.after);
        if (error) return { ok: false, error };
        return { ok: true, events: [{ kind: "sectionMoved", payload: command.payload }] };
      },
    ),
    removeSection: define.handle<{ section: SectionId }, ["sectionRemoved"]>()<DocumentError>(({ state, command }) => {
      const error = missing(state, command.payload.section);
      if (error) return { ok: false, error };
      return { ok: true, events: [{ kind: "sectionRemoved", payload: command.payload }] };
    }),
  };
});

/** The document aggregate. */
export const Document = DomainEntity.combine({
  parts: { absent: Absent, present: Present },
  getKind: (state) => (state === undefined ? "absent" : "present"),
});
