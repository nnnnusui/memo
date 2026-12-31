import { configureLogging, defineLogModule, getConsoleSink } from "@/shared/logging";

export const WebLog = defineLogModule("web");

export const pageLogger = WebLog.getLogger(["page"]);

export const syncLogger = WebLog.getLogger(["sync"]);

export const graphLogger = WebLog.getLogger(["graph"]);

/** Has to be called once, before anything logs. */
export const initLogging = () => {
  configureLogging({ sink: getConsoleSink(), modules: [WebLog], lowestLevel: import.meta.env.DEV ? "debug" : "info" });
};
