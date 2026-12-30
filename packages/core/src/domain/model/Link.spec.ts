import { describe, expect, it } from "vitest";

import { Command } from "@/shared/core/es/runtime/Command";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { AnyEvent } from "@/shared/core/es/runtime/Event";

import { LinkId, ReferentId } from "../id";
import { Link, type LinkEnd, type LinkState } from "./Link";
import { LinkKind } from "./Vocabulary";

const referent = (id: string): LinkEnd => ({ kind: "referent", id: ReferentId.from(id) });

const link = Link as unknown as AnyAggregate;
const father = ReferentId.from("father");

const run = (state: LinkState | undefined, kind: string, payload: unknown) => {
  const result = link.handle(state, Command.create(kind, payload));
  if (!result.ok) return { error: result.error };
  const events = result.events.map((event) => ({ ...event, metadata: {} }) as unknown as AnyEvent);
  return { state: events.reduce((current, event) => link.apply(current, event) as LinkState, state) };
};

const create = (payload: Record<string, unknown>) =>
  run(undefined, "create", { id: LinkId.from("l"), kind: LinkKind.relation, source: referent("a"), target: referent("b"), ...payload });

describe("Link", () => {
  it("keeps the relation a link of kind relation is created with, and refuses one elsewhere", () => {
    expect(create({ relation: father }).state?.relation).toBe("father");
    expect(create({})).toEqual({ error: { kind: "relationMismatch" } });
    expect(create({ kind: LinkKind.refersTo, relation: father })).toEqual({ error: { kind: "relationMismatch" } });
    expect(create({ kind: LinkKind.refersTo }).state).not.toHaveProperty("relation");
  });

  it("changes the relation of a link of kind relation only", () => {
    const state = create({ relation: father }).state;
    const labeled = run(state, "relabel", { relation: ReferentId.from("mother") }).state;
    expect(labeled?.relation).toBe("mother");
    expect(run(create({ kind: LinkKind.refersTo }).state, "relabel", { relation: father })).toEqual({ error: { kind: "relationMismatch" } });
    const deleted = run(labeled, "delete", {}).state;
    expect(run(deleted, "relabel", { relation: father })).toEqual({ error: { kind: "deleted" } });
  });

  it("is as before once a deletion is taken back, and only then", () => {
    const state = create({ relation: father }).state;
    const deleted = run(state, "delete", {}).state;
    expect(run(deleted, "restore", {}).state).toEqual(state);
    expect(run(state, "restore", {})).toEqual({ error: { kind: "notDeleted" } });
  });

  it("refuses a self link except for inverseOf, so a symmetric relation is its own inverse", () => {
    expect(create({ target: referent("a"), relation: father })).toEqual({ error: { kind: "selfLink" } });
    const sibling = create({ kind: LinkKind.inverseOf, source: referent("sibling"), target: referent("sibling") }).state;
    expect(sibling?.target).toEqual(referent("sibling"));
    const other = create({ kind: LinkKind.inverseOf, source: referent("sibling"), target: referent("spouse") }).state;
    expect(run(other, "retarget", { target: referent("sibling") }).state?.target).toEqual(referent("sibling"));
  });
});
