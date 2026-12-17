import ttsc from "@ttsc/unplugin/vite";
import type { Plugin } from "vite";

type Transform = (this: unknown, code: string, id: string) => unknown;

/** The part of Vitest's plugin context used here, so that this helper does not depend on Vitest's types. */
type VitestContext = {
  defineCacheKeyGenerator: (generate: (context: { sourceCode: string }) => string | false | undefined) => void;
};

const mentionsTypia = (code: string): boolean => code.includes("typia");

/**
 * Typia's transform through `ttsc`, which writes the validators of `createValidate<T>()` at build time, for the specs
 * and the web build. Only modules that mention typia go through it, as each transform waits for the type check of
 * its project. The plugin is named here rather than read from the tsconfigs, which would make every package depend
 * on Typia.
 *
 * Vitest's file module cache keys a module by its own source, but the validators Typia writes follow the types the
 * module imports, so a module that mentions typia is never cached: a changed command type would otherwise keep its old
 * validator.
 */
export const typia = (): Plugin => {
  const plugin = ttsc({ plugins: [{ transform: "typia/lib/transform" }] }) as Plugin & { transform: Transform };
  const { transform } = plugin;
  return {
    ...plugin,
    transform(this: unknown, code: string, id: string) {
      return mentionsTypia(code) ? transform.call(this, code, id) : null;
    },
    configureVitest(context: VitestContext) {
      context.defineCacheKeyGenerator(({ sourceCode }) => (mentionsTypia(sourceCode) ? false : undefined));
    },
  } as Plugin;
};
