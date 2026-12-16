import ttsc from "@ttsc/unplugin/vite";
import type { Plugin } from "vite";

type Transform = (this: unknown, code: string, id: string) => unknown;

/**
 * Typia's transform through `ttsc`, which writes the validators of `createValidate<T>()` at build time, for the specs
 * and the web build. Only modules that mention typia go through it, as each transform waits for the type check of
 * its project. The plugin is named here rather than read from the tsconfigs, which would make every package depend
 * on Typia.
 */
export const typia = (): Plugin => {
  const plugin = ttsc({ plugins: [{ transform: "typia/lib/transform" }] }) as Plugin & { transform: Transform };
  const { transform } = plugin;
  return {
    ...plugin,
    transform(this: unknown, code: string, id: string) {
      return code.includes("typia") ? transform.call(this, code, id) : null;
    },
  } as Plugin;
};
