import { getLogger } from "@logtape/logtape";

/**
 * A module's place in the log categories: its loggers are under `[name]`, then the part they belong to (e.g.
 * `["web", "layout"]`), so that a module's level is set once for all of them. Modules only get loggers; the entry of
 * the product configures them (`configureLogging`), and until then they log nothing.
 * @example
 *   const WebLog = defineLogModule("web");
 *   const logger = WebLog.getLogger(["layout"]);
 *   logger.warn("Could not save the layout {key}", { key });
 */
export const defineLogModule = (name: string) => ({
  name,
  category: [name] as const,
  getLogger: (sub: readonly string[] = []) => getLogger([name, ...sub]),
});

export type LogModule = ReturnType<typeof defineLogModule>;
