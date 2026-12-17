import { describe, expect, it } from "vitest";

import { Command } from "@/shared/core/es/runtime/Command";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import type { AnyEvent } from "@/shared/core/es/runtime/Event";

import { LinkId, ReferentId } from "../id";
import { Link, type LinkEnd, type LinkState } from "./Link";
import { inverseOf, refersTo, relation } from "./LinkKind";

const referent = (id: string): LinkEnd => ({ kind: "referent", id: ReferentId.from(id) });

const link = Link as unknown as AnyAggregate;

/** Handles `kind` on `state` and applies its events, as the bus and a replica would, or gives the error. */
const run = (state: LinkState | undefined, kind: string, payload: unknown) => {
  const result = link.handle(state, Command.create(kind, payload));
  if (!result.ok) return { error: result.error };
  const events = result.events.map((event) => ({ ...event, metadata: {} }) as unknown as AnyEvent);
  return { state: events.reduce((current, event) => link.apply(current, event) as LinkState, state) };
};

const create = (payload: Record<string, unknown>) =>
  run(undefined, "create", { id: LinkId.from("l"), kind: relation, source: referent("a"), target: referent("b"), ...payload });

describe("Link", () => {
  it("keeps the relation a link is created with", () => {
    expect(create({ relation: ReferentId.from("father") }).state?.relation).toBe("father");
    expect(create({}).state).not.toHaveProperty("relation");
  });

  it("sets and clears the relation", () => {
    const state = create({ kind: refersTo }).state;
    const labeled = run(state, "relabel", { relation: ReferentId.from("father") }).state;
    expect(labeled?.relation).toBe("father");
    expect(run(labeled, "relabel", {}).state).not.toHaveProperty("relation");
    const deleted = run(labeled, "delete", {}).state;
    expect(run(deleted, "relabel", {})).toEqual({ error: { kind: "deleted" } });
  });

  it("refuses a self link except for inverseOf, so a symmetric relation is its own inverse", () => {
    expect(create({ target: referent("a") })).toEqual({ error: { kind: "selfLink" } });
    const sibling = create({ kind: inverseOf, source: referent("sibling"), target: referent("sibling") }).state;
    expect(sibling?.target).toEqual(referent("sibling"));
    const other = create({ kind: inverseOf, source: referent("sibling"), target: referent("spouse") }).state;
    expect(run(other, "retarget", { target: referent("sibling") }).state?.target).toEqual(referent("sibling"));
  });
});
