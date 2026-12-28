import { configureSync, type LogLevel, type Sink } from "@logtape/logtape";

import type { LogModule } from "./defineLogModule";

/** LogTape's own meta logger is kept to warnings, as it announces itself on start otherwise. */
export const configureLogging = (p: {
  sink: Sink;
  modules: readonly LogModule[];
  lowestLevel: LogLevel;
  /** By module name, in place of `lowestLevel`. */
  levels?: Readonly<Record<string, LogLevel | undefined>>;
}) => {
  configureSync({
    reset: true,
    sinks: { main: p.sink },
    loggers: [
      { category: ["logtape", "meta"], lowestLevel: "warning", sinks: ["main"] },
      ...p.modules.map((module) => ({
        category: [...module.category],
        lowestLevel: p.levels?.[module.name] ?? p.lowestLevel,
        sinks: ["main"],
      })),
    ],
  });
};
