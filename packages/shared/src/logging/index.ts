export * from "./configureLogging";
export * from "./defineLogModule";
export type { LogLevel, LogRecord, Logger, Sink } from "@logtape/logtape";
// The browser's console, re-exported so that the packages that log need not depend on LogTape.
export { getConsoleSink } from "@logtape/logtape";
