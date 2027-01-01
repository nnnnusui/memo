import { describe, expect, it } from "vitest";

import { Command } from "@/shared/core/es/runtime/Command";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { AnyEvent } from "@/shared/core/es/runtime/Event";

import { doStep } from "../revertFixture";
import { DocumentId, ReferentId, WorkspaceId } from "../id";
import { isRelation, Referent, type ReferentState } from "./Referent";
import { ReferentKind } from "./Vocabulary";

const referent = Referent as unknown as AnyAggregate;

/** `unsupported` when the state does not take the command. */
const run = (state: ReferentState | undefined, kind: string, payload: unknown) => {
  let result: ReturnType<AnyAggregate["handle"]>;
  try {
    result = referent.handle(state, Command.create(kind, payload));
  } catch {
    return { unsupported: kind };
  }
  if (!result.ok) return { error: result.error };
  const events = result.events.map((event) => ({ ...event, metadata: {} }) as unknown as AnyEvent);
  return { state: events.reduce((current, event) => referent.apply(current, event) as ReferentState, state) };
};

const workspace = { kind: "workspace", id: WorkspaceId.from("w") } as const;
const created = (kind: string) => run(undefined, "create", {
  id: ReferentId.from("r"),
  kind,
  label: "健",
  parent: kind === ReferentKind.comment ? { kind: "document", id: DocumentId.from("d") } : workspace,
}).state;

describe("Referent", () => {
  it("promotes a comment to a topic of the workspace, keeping its label and aliases", () => {
    const comment = run(created(ReferentKind.comment), "addAlias", { alias: "a", text: "けん" }).state;
    const topic = run(comment, "promote", { parent: workspace }).state;
    expect(topic).toMatchObject({ kind: ReferentKind.topic, parent: workspace, label: "健", aliases: { a: "けん" } });
    expect(run(topic, "promote", { parent: workspace })).toEqual({ unsupported: "promote" });
  });

  it("marks a topic as a relation once, and never a comment", () => {
    const topic = created(ReferentKind.topic);
    expect(isRelation(topic!)).toBe(false);
    const relation = run(topic, "markAsRelation", {}).state;
    expect(relation).toMatchObject({ kind: ReferentKind.topic, asRelation: true });
    expect(isRelation(relation!)).toBe(true);
    expect(run(relation, "markAsRelation", {})).toEqual({ unsupported: "markAsRelation" });
    expect(run(created(ReferentKind.comment), "markAsRelation", {})).toEqual({ unsupported: "markAsRelation" });
  });

  it("takes the relation mark off, and refuses a referent that has none", () => {
    const relation = run(created(ReferentKind.topic), "markAsRelation", {}).state;
    const topic = run(relation, "unmarkAsRelation", {}).state;
    expect(topic).not.toHaveProperty("asRelation");
    expect(run(topic, "unmarkAsRelation", {})).toEqual({ unsupported: "unmarkAsRelation" });
    expect(run(topic, "markAsRelation", {}).state).toMatchObject({ asRelation: true });
  });

  it("takes no command once deleted but the one that takes it back", () => {
    const deleted = run(created(ReferentKind.comment), "delete", {}).state;
    expect(deleted).toMatchObject({ kind: ReferentKind.comment, deleted: true });
    expect(run(deleted, "promote", { parent: workspace })).toEqual({ unsupported: "promote" });
    expect(run(deleted, "rename", { label: "健" })).toEqual({ unsupported: "rename" });
    expect(run(deleted, "delete", {})).toEqual({ unsupported: "delete" });
    expect(run(deleted, "restore", {}).state).toEqual(created(ReferentKind.comment));
    expect(run(created(ReferentKind.comment), "restore", {})).toEqual({ unsupported: "restore" });
  });

  it("names a referent by an optional label, which can be taken off but not left blank", () => {
    const section = run(undefined, "create", { id: "s", kind: ReferentKind.section, parent: { kind: "document", id: "d" } }).state;
    expect(section).not.toHaveProperty("label");
    expect(run(undefined, "create", { id: "s", kind: ReferentKind.topic, label: " ", parent: workspace })).toEqual({ error: { kind: "emptyLabel" } });
    expect(run(created(ReferentKind.topic), "unlabel", {}).state).not.toHaveProperty("label");
  });

  it("takes every change back, and the taking back too", () => {
    const topic = run(created(ReferentKind.topic), "addAlias", { alias: "a", text: "けん" }).state!;
    const unlabeled = run(topic, "unlabel", {}).state!;
    const relation = run(topic, "markAsRelation", {}).state!;
    for (const [before, kind, payload] of [
      [topic, "delete", {}],
      [topic, "rename", { label: "健二" }],
      [unlabeled, "rename", { label: "健二" }],
      [topic, "unlabel", {}],
      [topic, "addAlias", { alias: "b", text: "ケン" }],
      [topic, "removeAlias", { alias: "a" }],
      [topic, "markAsRelation", {}],
      [relation, "unmarkAsRelation", {}],
    ] as const) {
      const done = doStep(referent, before, [{ kind, payload }]);
      const undone = doStep(referent, done.state, done.undo);
      expect(done.state).not.toEqual(before);
      expect(undone.state).toEqual(before);
      expect(doStep(referent, undone.state, undone.undo).state).toEqual(done.state);
    }
  });

  it("refuses to take back a name that was changed since", () => {
    const topic = created(ReferentKind.topic);
    const renamed = doStep(referent, topic, [{ kind: "rename", payload: { label: "健二" } }]);
    const since = run(renamed.state as ReferentState, "rename", { label: "健三" }).state;
    expect(run(since, renamed.undo[0]!.kind, renamed.undo[0]!.payload)).toEqual({ error: { kind: "changedSince" } });
    expect(run(since, "unlabel", { from: "健二" })).toEqual({ error: { kind: "changedSince" } });
    expect(run(since, "rename", { label: "健", from: null })).toEqual({ error: { kind: "changedSince" } });
  });

  it("is taken back as it was created, but for a memo, and a section, which goes with its embed", () => {
    const undoOf = (kind: ReferentKind) => referent.revert!.created!({ state: undefined, event: { payload: { kind } } });
    expect(undoOf(ReferentKind.topic)).toEqual([{ kind: "delete", payload: {} }]);
    expect(undoOf(ReferentKind.section)).toEqual([]);
    expect(undoOf(ReferentKind.memo)).toBeUndefined();
  });

  it("deletes and restores a section as a part of the document it belongs to, and of no other", () => {
    const section = run(undefined, "create", { id: "s", kind: ReferentKind.section, parent: { kind: "document", id: "d" } }).state;
    expect(run(section, "deleteAsPartOf", { document: "d" }).state).toMatchObject({ deleted: true });
    expect(run(section, "deleteAsPartOf", { document: "e" })).toEqual({ error: { kind: "notPart" } });
    expect(run(created(ReferentKind.topic), "deleteAsPartOf", { document: "d" })).toEqual({ unsupported: "deleteAsPartOf" });
    const deleted = run(section, "delete", {}).state;
    expect(run(deleted, "restoreAsPartOf", { document: "d" }).state).toEqual(section);
    expect(run(deleted, "restoreAsPartOf", { document: "e" })).toEqual({ error: { kind: "notPart" } });
    expect(run(run(created(ReferentKind.topic), "delete", {}).state, "restoreAsPartOf", { document: "d" })).toEqual({ error: { kind: "notPart" } });
  });
});
