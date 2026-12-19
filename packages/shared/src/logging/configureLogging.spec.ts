import { afterEach, describe, expect, it } from "vitest";

import { resetSync, type LogRecord } from "@logtape/logtape";

import { configureLogging } from "./configureLogging";
import { defineLogModule } from "./defineLogModule";

describe("configureLogging", () => {
  afterEach(() => resetSync());

  it("logs each module from its own level, or the lowest one, under its name", () => {
    const records: LogRecord[] = [];
    const quiet = defineLogModule("quiet");
    const chatty = defineLogModule("chatty");
    configureLogging({ sink: (record) => records.push(record), modules: [quiet, chatty], lowestLevel: "debug", levels: { quiet: "warning" } });

    quiet.getLogger(["part"]).info("dropped");
    quiet.getLogger(["part"]).warn("kept {id}", { id: "a" });
    chatty.getLogger().debug("kept too");
    defineLogModule("unknown").getLogger().error("not configured");

    expect(records.map((record) => [record.category.join("."), record.level, record.message.join("")]))
      .toEqual([["quiet.part", "warning", "kept a"], ["chatty", "debug", "kept too"]]);
  });
});
