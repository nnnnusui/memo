import { configureLogging, defineLogModule, getConsoleSink } from "@/shared/logging";

/** The log module of the web frontend: its loggers are under `["web"]`, then the part they belong to. */
export const WebLog = defineLogModule("web");

/** The logger of the pages, such as a sample that failed to be stored. */
export const pageLogger = WebLog.getLogger(["page"]);

/**
 * Configures the loggers of the web frontend to the browser's console, from `debug` in development and `info` in a
 * build. Called once by the app as it starts rendering, before anything logs; importing a logger configures nothing.
 */
export const initLogging = () => {
  configureLogging({ sink: getConsoleSink(), modules: [WebLog], lowestLevel: import.meta.env.DEV ? "debug" : "info" });
};
