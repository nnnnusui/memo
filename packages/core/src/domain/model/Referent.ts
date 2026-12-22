import type { DomainCommand } from "@/shared/core/es/DomainCommand";
import { DomainEntity } from "@/shared/core/es/DomainEntity";
import type { HandleResult } from "@/shared/core/es/DomainEntity/Handle";
import type { DomainEvent, DomainEventInput } from "@/shared/core/es/DomainEvent";

import type { AliasId, DocumentId, ReferentId, WorkspaceId } from "../id";
import type { ReferentKind } from "./Vocabulary";

/** A workspace, as the parent of a topic or a memo. */
export type InWorkspace = { kind: "workspace"; id: WorkspaceId };

/** A document, as the parent of a comment, the one it annotates, or of a section, the one it is first embedded in. */
export type InDocument = { kind: "document"; id: DocumentId };

/** What a referent belongs to. */
export type ReferentParent = InWorkspace | InDocument;

/**
 * What every kind of referent has. Aliases have their own IDs so that a link can name the alias a text uses. Details
 * are not part of the referent: they are the document `details` names, which names the referent as its parent, so
 * they are text like any other. A referent is named by its `label`, which is optional, as a section's or a memo's name
 * comes from its body.
 */
type Common = {
  id: ReferentId;
  label?: string;
  /**
   * The name the system derives from the body of its details, written by the process of derived names, so lists show
   * a referent without a label without reading its body.
   */
  derivedName?: string;
  details?: DocumentId;
  aliases: Readonly<Record<AliasId, string>>;
  deleted: boolean;
};

/**
 * What a span is about, such as a term or a subject. `asRelation` marks one as a relation, such as 父親 or 出身大学,
 * which links are labeled with, so that one concept is both a topic and a relation; its properties, such as its
 * inverse, are links of the kinds `inverseOf` and `subRelationOf` to other relations.
 */
export type TopicState = Common & { kind: "topic"; parent: InWorkspace; asRelation?: true };

/** A comment, with its text in its details, on the document it annotates; promoted, it becomes a topic. */
export type CommentState = Common & { kind: "comment"; parent: InDocument };

/** A page of its workspace, whose details are its text. */
export type MemoState = Common & { kind: "memo"; parent: InWorkspace };

/** A part of a document, whose details are its body, embedded in the document it belongs to. */
export type SectionState = Common & { kind: "section"; parent: InDocument };

/**
 * Anything a link can point at, by its kind, each with the parent it may have. A type a user defines, when there are
 * any, is a link from the referent, not a kind.
 *
 * The referent aggregate has a part per state, so a command a state does not take is not handled there, and the bus
 * refuses it: a comment is promoted one way, to a topic of its workspace; a topic is marked as a relation, and unmarked
 * again, the links labeled with it not checked here, so the client unmarks one only once none use it; a section is
 * deleted as a part of its document; and a deleted referent takes no command.
 */
export type ReferentState = TopicState | CommentState | MemoState | SectionState;

/** Whether `referent` is a relation: a topic marked as one. */
export const isRelation = (referent: ReferentState): boolean => referent.kind === "topic" && referent.asRelation === true;

type Creation = { id: ReferentId; label?: string; details?: DocumentId };

/** What creates a referent of each kind, with the parent that kind may have. */
type CreatePayload
  = | (Creation & { kind: "topic"; parent: InWorkspace })
    | (Creation & { kind: "memo"; parent: InWorkspace })
    | (Creation & { kind: "comment"; parent: InDocument })
    | (Creation & { kind: "section"; parent: InDocument });

/**
 * Why a command on a referent is refused. `alreadyDescribed`: the referent has details already. `notPart`: the section
 * does not belong to the document.
 */
export type ReferentError
  = | { kind: "emptyLabel" }
    | { kind: "aliasNotFound"; alias: AliasId }
    | { kind: "alreadyDescribed" }
    | { kind: "notPart" };

type Emits<Kind extends string, Payload> = HandleResult<[DomainEventInput<Kind, Payload>], ReferentError>;
type Empty = Record<string, never>;

const emit = <Kind extends string, Payload>(kind: Kind, payload: Payload): Emits<Kind, Payload> =>
  ({ ok: true, events: [{ kind, payload }] });

/**
 * The events and commands every kind of referent takes, for a part whose state is `State`, written once and spread
 * into each part. They are plain functions of the shape `on` builds, so each part keeps its own state type.
 */
const common = <State extends ReferentState>() => ({
  apply: {
    renamed: (state: State, event: DomainEvent<string, { label: string }>): State =>
      ({ ...state, label: event.payload.label }),
    unlabeled: (state: State, _event: DomainEvent<string, Empty>): State => {
      const { label: _label, ...rest } = state;
      // Dropping an optional property keeps the state's kind.
      return rest as State;
    },
    nameDerived: (state: State, event: DomainEvent<string, { name: string | null }>): State => {
      const { derivedName: _old, ...rest } = state;
      return (event.payload.name === null ? rest : { ...rest, derivedName: event.payload.name }) as State;
    },
    described: (state: State, event: DomainEvent<string, { details: DocumentId }>): State =>
      ({ ...state, details: event.payload.details }),
    aliasAdded: (state: State, event: DomainEvent<string, { alias: AliasId; text: string }>): State =>
      ({ ...state, aliases: { ...state.aliases, [event.payload.alias]: event.payload.text } }),
    aliasRemoved: (state: State, event: DomainEvent<string, { alias: AliasId }>): State => {
      const { [event.payload.alias]: _removed, ...aliases } = state.aliases;
      return { ...state, aliases };
    },
    deleted: (state: State, _event: DomainEvent<string, Empty>): State => ({ ...state, deleted: true }),
  },
  handle: {
    rename: (_state: State, command: DomainCommand<string, { label: string }>): Emits<"renamed", { label: string }> =>
      (command.payload.label.trim() === "" ? { ok: false, error: { kind: "emptyLabel" } } : emit("renamed", command.payload)),
    /** Takes the label off, so the referent is named by its body, or by its kind. */
    unlabel: (_state: State, _command: DomainCommand<string, Empty>): Emits<"unlabeled", Empty> => emit("unlabeled", {}),
    /** Sets the name derived from the body of its details, or clears it with `null`; sent by the system only. */
    deriveName: (_state: State, command: DomainCommand<string, { name: string | null }>): Emits<"nameDerived", { name: string | null }> =>
      emit("nameDerived", command.payload),
    /** Gives a referent that has none its details, the document `details`, which is then created under it. */
    describe: (state: State, command: DomainCommand<string, { details: DocumentId }>): Emits<"described", { details: DocumentId }> =>
      (state.details === undefined ? emit("described", command.payload) : { ok: false, error: { kind: "alreadyDescribed" } }),
    addAlias: (_state: State, command: DomainCommand<string, { alias: AliasId; text: string }>): Emits<"aliasAdded", { alias: AliasId; text: string }> =>
      emit("aliasAdded", command.payload),
    removeAlias: (state: State, command: DomainCommand<string, { alias: AliasId }>): Emits<"aliasRemoved", { alias: AliasId }> => {
      const { alias } = command.payload;
      return alias in state.aliases ? emit("aliasRemoved", command.payload) : { ok: false, error: { kind: "aliasNotFound", alias } };
    },
    delete: (_state: State, _command: DomainCommand<string, Empty>): Emits<"deleted", Empty> => emit("deleted", {}),
  },
});

const Absent = DomainEntity.on<undefined>()(({ apply }) => ({
  created: apply<CreatePayload, ReferentState>(({ event }) => ({ ...event.payload, aliases: {}, deleted: false })),
}))((define) => ({
  create: define.handle<CreatePayload, ["created"]>()<ReferentError>(({ command }) =>
    command.payload.label?.trim() === ""
      ? { ok: false, error: { kind: "emptyLabel" } }
      : { ok: true, events: [{ kind: "created", payload: command.payload }] }),
}));

type PlainTopic = TopicState & { asRelation?: never };
type Relation = TopicState & { asRelation: true };

const Topic = DomainEntity.on<PlainTopic>()(({ apply }) => ({
  ...common<PlainTopic>().apply,
  markedAsRelation: apply<Empty, Relation>(({ state }) => ({ ...state, asRelation: true })),
}))((define) => ({
  ...common<PlainTopic>().handle,
  /** Marks the topic as a relation, which links may then be labeled with. */
  markAsRelation: define.handle<Empty, ["markedAsRelation"]>()<ReferentError>(() => emit("markedAsRelation", {})),
}));

const RelationPart = DomainEntity.on<Relation>()(({ apply }) => ({
  ...common<Relation>().apply,
  unmarkedAsRelation: apply<Empty, PlainTopic>(({ state }) => {
    const { asRelation: _mark, ...rest } = state;
    return rest;
  }),
}))((define) => ({
  ...common<Relation>().handle,
  /** Takes the relation mark off, so the topic is a topic only. */
  unmarkAsRelation: define.handle<Empty, ["unmarkedAsRelation"]>()<ReferentError>(() => emit("unmarkedAsRelation", {})),
}));

const Comment = DomainEntity.on<CommentState>()(({ apply }) => ({
  ...common<CommentState>().apply,
  promoted: apply<{ parent: InWorkspace }, PlainTopic>(({ state, event }) =>
    ({ ...state, kind: "topic", parent: event.payload.parent })),
}))((define) => ({
  ...common<CommentState>().handle,
  /**
   * Promotes the comment to a topic of `parent`, the workspace that holds the commented document, which the policy
   * checks. Its details, aliases and the annotation that points at it stay.
   */
  promote: define.handle<{ parent: InWorkspace }, ["promoted"]>()<ReferentError>(({ command }) => emit("promoted", command.payload)),
}));

const Memo = DomainEntity.on<MemoState>()(() => ({ ...common<MemoState>().apply }))(() => ({ ...common<MemoState>().handle }));

const Section = DomainEntity.on<SectionState>()(() => ({ ...common<SectionState>().apply }))((define) => ({
  ...common<SectionState>().handle,
  /**
   * Deletes the section when it belongs to `document`, as when its embed was removed from the document it belongs to;
   * one that belongs elsewhere is refused with `notPart`, and stays.
   */
  deleteAsPartOf: define.handle<{ document: DocumentId }, ["deleted"]>()<ReferentError>(({ state, command }) =>
    (state.parent.id === command.payload.document ? emit("deleted", {}) : { ok: false, error: { kind: "notPart" } })),
}));

/** A deleted referent: kept so that what pointed at it can tell, and taking no command. */
const Deleted = DomainEntity.on<ReferentState>()(() => ({}))(() => ({}));

/** The referent aggregate, a part per state. */
export const Referent = DomainEntity.combine({
  parts: { absent: Absent, topic: Topic, relation: RelationPart, comment: Comment, memo: Memo, section: Section, deleted: Deleted },
  getKind: (state: ReferentState | undefined) => {
    if (state === undefined) return "absent";
    if (state.deleted) return "deleted";
    if (state.kind === "topic") return state.asRelation ? "relation" : "topic";
    return state.kind;
  },
});

/** The kinds of referent, re-exported for the readers of a referent's state. */
export type { ReferentKind };
