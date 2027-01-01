import type { DomainCommand } from "@/shared/core/es/DomainCommand";
import { DomainEntity } from "@/shared/core/es/DomainEntity";
import type { HandleResult } from "@/shared/core/es/DomainEntity/Handle";
import type { DomainEvent, DomainEventInput } from "@/shared/core/es/DomainEvent";

import type { AliasId, DocumentId, ReferentId, WorkspaceId } from "../id";
import type { ReferentKind } from "./Vocabulary";

export type InWorkspace = { kind: "workspace"; id: WorkspaceId };

/** The document that a comment annotates, or that a section is a part of. */
export type InDocument = { kind: "document"; id: DocumentId };

export type ReferentParent = InWorkspace | InDocument;

type Common = {
  id: ReferentId;
  label?: string;
  derivedName?: string;
  aliases: Readonly<Record<AliasId, string>>;
  deleted: boolean;
};

export type TopicState = Common & { kind: "topic"; parent: InWorkspace; asRelation?: true };

export type CommentState = Common & { kind: "comment"; parent: InDocument };

export type MemoState = Common & { kind: "memo"; parent: InWorkspace };

export type SectionState = Common & { kind: "section"; parent: InDocument };

/**
 * The aggregate has a part per state, so that a command a state does not take is refused as unsupported. The links
 * labeled with a relation are not checked here as it is unmarked, so the client does that only once none use it.
 */
export type ReferentState = TopicState | CommentState | MemoState | SectionState;

export const isRelation = (referent: ReferentState): boolean => referent.kind === "topic" && referent.asRelation === true;

type Creation = { id: ReferentId; label?: string };

type CreatePayload
  = | (Creation & { kind: "topic"; parent: InWorkspace })
    | (Creation & { kind: "memo"; parent: InWorkspace })
    | (Creation & { kind: "comment"; parent: InDocument })
    | (Creation & { kind: "section"; parent: InDocument });

/** `notPart`: the section does not belong to the document. `changedSince`: the label is not the `from` that the command names. */
export type ReferentError
  = | { kind: "emptyLabel" }
    | { kind: "aliasNotFound"; alias: AliasId }
    | { kind: "notPart" }
    | { kind: "changedSince" };

type Emits<Kind extends string, Payload> = HandleResult<[DomainEventInput<Kind, Payload>], ReferentError>;
type Empty = Record<string, never>;

/** With `from`, only while that is the label, `null` for none. */
type RenamePayload = { label: string; from?: string | null };
type UnlabelPayload = { from?: string };

const refused = (kind: "emptyLabel" | "changedSince"): { ok: false; error: ReferentError } => ({ ok: false, error: { kind } });

const isLabeled = ({ label }: ReferentState, from: string | null | undefined): boolean => from === undefined || from === (label ?? null);

const emit = <Kind extends string, Payload>(kind: Kind, payload: Payload): Emits<Kind, Payload> =>
  ({ ok: true, events: [{ kind, payload }] });

/** Plain functions of the shape that `on` builds, so that each part they are spread into keeps its own state type. */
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
    aliasAdded: (state: State, event: DomainEvent<string, { alias: AliasId; text: string }>): State =>
      ({ ...state, aliases: { ...state.aliases, [event.payload.alias]: event.payload.text } }),
    aliasRemoved: (state: State, event: DomainEvent<string, { alias: AliasId }>): State => {
      const { [event.payload.alias]: _removed, ...aliases } = state.aliases;
      return { ...state, aliases };
    },
    deleted: (state: State, _event: DomainEvent<string, Empty>): State => ({ ...state, deleted: true }),
  },
  handle: {
    rename: (state: State, command: DomainCommand<string, RenamePayload>): Emits<"renamed", { label: string }> => {
      const { label, from } = command.payload;
      if (!isLabeled(state, from)) return refused("changedSince");
      return label.trim() === "" ? refused("emptyLabel") : emit("renamed", { label });
    },
    unlabel: (state: State, command: DomainCommand<string, UnlabelPayload>): Emits<"unlabeled", Empty> =>
      (isLabeled(state, command.payload.from) ? emit("unlabeled", {}) : refused("changedSince")),
    /** `null` clears it. */
    deriveName: (_state: State, command: DomainCommand<string, { name: string | null }>): Emits<"nameDerived", { name: string | null }> =>
      emit("nameDerived", command.payload),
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
  unmarkAsRelation: define.handle<Empty, ["unmarkedAsRelation"]>()<ReferentError>(() => emit("unmarkedAsRelation", {})),
}));

const Comment = DomainEntity.on<CommentState>()(({ apply }) => ({
  ...common<CommentState>().apply,
  promoted: apply<{ parent: InWorkspace }, PlainTopic>(({ state, event }) =>
    ({ ...state, kind: "topic", parent: event.payload.parent })),
}))((define) => ({
  ...common<CommentState>().handle,
  promote: define.handle<{ parent: InWorkspace }, ["promoted"]>()<ReferentError>(({ command }) => emit("promoted", command.payload)),
}));

const Memo = DomainEntity.on<MemoState>()(() => ({ ...common<MemoState>().apply }))(() => ({ ...common<MemoState>().handle }));

type MoveAsPartPayload = { document: DocumentId; from: DocumentId };

const Section = DomainEntity.on<SectionState>()(({ apply }) => ({
  ...common<SectionState>().apply,
  movedAsPart: apply<MoveAsPartPayload>(({ state, event }) => ({ ...state, parent: { kind: "document", id: event.payload.document } })),
}))((define) => ({
  ...common<SectionState>().handle,
  moveAsPartOf: define.handle<MoveAsPartPayload, ["movedAsPart"]>()<ReferentError>(({ state, command }) =>
    (state.parent.id === command.payload.from ? emit("movedAsPart", command.payload) : { ok: false, error: { kind: "notPart" } })),
  deleteAsPartOf: define.handle<{ document: DocumentId }, ["deleted"]>()<ReferentError>(({ state, command }) =>
    (state.parent.id === command.payload.document ? emit("deleted", {}) : { ok: false, error: { kind: "notPart" } })),
}));

/** Kept so that what pointed at it can tell, and to be restored. */
const Deleted = DomainEntity.on<ReferentState>()(({ apply }) => ({
  restored: apply<Empty>(({ state }) => ({ ...state, deleted: false })),
}))((define) => ({
  restore: define.handle<Empty, ["restored"]>()<ReferentError>(() => emit("restored", {})),
  restoreAsPartOf: define.handle<{ document: DocumentId }, ["restored"]>()<ReferentError>(({ state, command }) =>
    (state.kind === "section" && state.parent.id === command.payload.document
      ? emit("restored", {})
      : { ok: false, error: { kind: "notPart" } })),
}));

const Combined = DomainEntity.combine({
  parts: { absent: Absent, topic: Topic, relation: RelationPart, comment: Comment, memo: Memo, section: Section, deleted: Deleted },
  getKind: (state: ReferentState | undefined) => {
    if (state === undefined) return "absent";
    if (state.deleted) return "deleted";
    if (state.kind === "topic") return state.asRelation ? "relation" : "topic";
    return state.kind;
  },
});

const remove = { kind: "delete", payload: {} } as const;

export const Referent = DomainEntity.revertible(Combined, {
  // A section goes with its embed, which `EmbeddedSection` sees to.
  created: ({ event: { payload } }) => (payload.kind === "memo" ? undefined : payload.kind === "section" ? [] : [remove]),
  deleted: () => [{ kind: "restore", payload: {} }],
  restored: () => [remove],
  renamed: ({ state, event }) => {
    const from = event.payload.label;
    return [state.label === undefined ? { kind: "unlabel", payload: { from } } : { kind: "rename", payload: { label: state.label, from } }];
  },
  unlabeled: ({ state }) => (state.label === undefined ? [] : [{ kind: "rename", payload: { label: state.label, from: null } }]),
  nameDerived: () => undefined,
  aliasAdded: ({ event }) => [{ kind: "removeAlias", payload: { alias: event.payload.alias } }],
  aliasRemoved: ({ state, event: { payload: { alias } } }) => {
    const text = state.aliases[alias];
    return text === undefined ? [] : [{ kind: "addAlias", payload: { alias, text } }];
  },
  promoted: () => undefined,
  // Goes back with its embed, which `MovedBlock` sees to.
  movedAsPart: () => [],
  markedAsRelation: () => [{ kind: "unmarkAsRelation", payload: {} }],
  unmarkedAsRelation: () => [{ kind: "markAsRelation", payload: {} }],
});

export type { ReferentKind };
