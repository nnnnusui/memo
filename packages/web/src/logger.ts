import { configureLogging, defineLogModule, getConsoleSink } from "@/shared/logging";

/** */
export const WebLog = defineLogModule("web");

/** */
export const pageLogger = WebLog.getLogger(["page"]);

/** */
export const syncLogger = WebLog.getLogger(["sync"]);

/**
 * Configures the loggers of the web frontend to the browser's console, from `debug` in development and `info` in a
 * build. Called once by the app as it starts rendering, before anything logs; importing a logger configures nothing.
 */
export const initLogging = () => {
  configureLogging({ sink: getConsoleSink(), modules: [WebLog], lowestLevel: import.meta.env.DEV ? "debug" : "info" });
};
