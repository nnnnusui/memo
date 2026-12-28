import { expect, it } from "vitest";

import { WorkspaceId } from "@/core/domain/id";

import { Workspaces } from "./Workspaces";

const [a, b, c] = ["a", "b", "c"].map((id) => WorkspaceId.from(id)) as [WorkspaceId, WorkspaceId, WorkspaceId];

it("picks the chosen workspace, else the last used, else the first, among those listed", () => {
  expect(Workspaces.pick([a, b, c], c, b)).toBe(c);
  expect(Workspaces.pick([a, b], undefined, b)).toBe(b);
  expect(Workspaces.pick([a, b], c, undefined)).toBe(a);
  expect(Workspaces.pick([a], c, b)).toBe(a);
  expect(Workspaces.pick([], c, b)).toBeUndefined();
});
