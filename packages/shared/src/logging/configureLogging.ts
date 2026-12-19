import { configureSync, type LogLevel, type Sink } from "@logtape/logtape";

import type { LogModule } from "./defineLogModule";

/**
 * Configures the loggers of `modules`, once, from the entry of the product: every module at `lowestLevel` unless
 * `levels` names its own, all to `sink`. LogTape's own meta logger only tells of warnings and worse, which also keeps it
 * from announcing itself on start. Configuring again replaces what was configured before.
 * @example
 *   configureLogging({ sink: getConsoleSink(), modules: [WebLog], lowestLevel: "info" });
 */
export const configureLogging = (p: {
  sink: Sink;
  modules: readonly LogModule[];
  lowestLevel: LogLevel;
  /** A level per module name, in place of `lowestLevel`. */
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
