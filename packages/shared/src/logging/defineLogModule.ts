import { getLogger } from "@logtape/logtape";

/** A logger logs nothing until the entry of the product calls `configureLogging`. */
export const defineLogModule = (name: string) => ({
  name,
  category: [name] as const,
  getLogger: (sub: readonly string[] = []) => getLogger([name, ...sub]),
});

export type LogModule = ReturnType<typeof defineLogModule>;
