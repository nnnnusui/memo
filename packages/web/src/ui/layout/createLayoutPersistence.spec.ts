import { afterEach, describe, expect, it } from "vitest";

import { configureLogging, type LogRecord } from "@/shared/logging";
import { WebLog } from "@/web/logger";

import { createLayoutPersistence } from "./createLayoutPersistence";

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
};

describe("createLayoutPersistence", () => {
  const records: LogRecord[] = [];
  configureLogging({ sink: (record) => records.push(record), modules: [WebLog], lowestLevel: "debug" });
  afterEach(() => {
    records.length = 0;
  });

  it("saves each value as JSON under the storage key, and loads it back", () => {
    const storage = memoryStorage();
    const persistence = createLayoutPersistence(() => storage, "layout");
    persistence.save("app-panel", { width: 320 });
    expect(storage.getItem("layout:app-panel")).toBe("{\"width\":320}");
    expect(persistence.load("app-panel")).toEqual({ width: 320 });
    expect(persistence.load("app-other")).toBeUndefined();
  });

  it("reads unreadable values as undefined and leaves unwritable ones to the session, logging both", () => {
    const storage = memoryStorage();
    storage.setItem("layout:broken", "{");
    expect(createLayoutPersistence(() => storage, "layout").load("broken")).toBeUndefined();
    const unavailable = createLayoutPersistence(() => { throw new Error("unavailable"); }, "layout");
    expect(unavailable.load("panel")).toBeUndefined();
    expect(() => unavailable.save("panel", 1)).not.toThrow();
    expect(records.map((record) => [record.category.join("."), record.level])).toEqual(Array(3).fill(["web.layout", "warning"]));
  });
});
