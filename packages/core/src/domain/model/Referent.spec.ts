import { describe, expect, it } from "vitest";

import { Command } from "@/shared/core/es/runtime/Command";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { AnyEvent } from "@/shared/core/es/runtime/Event";

import { DocumentId, ReferentId, WorkspaceId } from "../id";
import { isRelation, Referent, type ReferentState } from "./Referent";
import { ReferentKind } from "./Vocabulary";

const referent = Referent as unknown as AnyAggregate;

/** Handles `kind` on `state` and applies its events, as the bus and a replica would, or gives the error. */
const run = (state: ReferentState | undefined, kind: string, payload: unknown) => {
  const result = referent.handle(state, Command.create(kind, payload));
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
    expect(run(topic, "promote", { parent: workspace })).toEqual({ error: { kind: "notComment" } });
  });

  it("marks a topic as a relation once, and never a comment", () => {
    const topic = created(ReferentKind.topic);
    expect(isRelation(topic!)).toBe(false);
    const relation = run(topic, "markAsRelation", {}).state;
    expect(relation).toMatchObject({ kind: ReferentKind.topic, asRelation: true });
    expect(isRelation(relation!)).toBe(true);
    expect(run(relation, "markAsRelation", {})).toEqual({ error: { kind: "alreadyRelation" } });
    expect(run(created(ReferentKind.comment), "markAsRelation", {})).toEqual({ error: { kind: "notTopic" } });
  });

  it("takes the relation mark off, and refuses a referent that has none", () => {
    const relation = run(created(ReferentKind.topic), "markAsRelation", {}).state;
    const topic = run(relation, "unmarkAsRelation", {}).state;
    expect(topic).not.toHaveProperty("asRelation");
    expect(run(topic, "unmarkAsRelation", {})).toEqual({ error: { kind: "notRelation" } });
    expect(run(topic, "markAsRelation", {}).state).toMatchObject({ asRelation: true });
  });

  it("refuses to promote or mark a deleted referent", () => {
    expect(run(run(created(ReferentKind.comment), "delete", {}).state, "promote", { parent: workspace })).toEqual({ error: { kind: "deleted" } });
    expect(run(run(created(ReferentKind.topic), "delete", {}).state, "markAsRelation", {})).toEqual({ error: { kind: "deleted" } });
  });

  it("names a referent by an optional label, which can be taken off but not left blank", () => {
    const section = run(undefined, "create", { id: "s", kind: ReferentKind.section, parent: { kind: "document", id: "d" } }).state;
    expect(section).not.toHaveProperty("label");
    expect(run(undefined, "create", { id: "s", kind: ReferentKind.topic, label: " ", parent: workspace })).toEqual({ error: { kind: "emptyLabel" } });
    expect(run(created(ReferentKind.topic), "unlabel", {}).state).not.toHaveProperty("label");
  });

  it("gives its details once, at its creation or later", () => {
    const withDetails = run(undefined, "create", { id: "r", kind: ReferentKind.topic, parent: workspace, details: "d" }).state;
    expect(withDetails).toMatchObject({ details: "d" });
    expect(run(withDetails, "describe", { details: "e" })).toEqual({ error: { kind: "alreadyDescribed" } });
    expect(run(created(ReferentKind.topic), "describe", { details: "e" }).state).toMatchObject({ details: "e" });
  });

  it("deletes itself as a part of the document it belongs to, and of no other", () => {
    const section = run(undefined, "create", { id: "s", kind: ReferentKind.section, parent: { kind: "document", id: "d" } }).state;
    expect(run(section, "deleteAsPartOf", { document: "d" }).state).toMatchObject({ deleted: true });
    expect(run(section, "deleteAsPartOf", { document: "e" })).toEqual({ error: { kind: "notPart" } });
    expect(run(created(ReferentKind.topic), "deleteAsPartOf", { document: "d" })).toEqual({ error: { kind: "notPart" } });
  });
});
