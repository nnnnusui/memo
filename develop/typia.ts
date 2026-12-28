import ttsc from "@ttsc/unplugin/vite";
import type { Plugin } from "vite";

type Transform = (this: unknown, code: string, id: string) => unknown;

type VitestContext = {
  defineCacheKeyGenerator: (generate: (context: { sourceCode: string }) => string | false | undefined) => void;
};

const mentionsTypia = (code: string): boolean => code.includes("typia");

/**
 * Only modules that mention typia are transformed, as each waits for the type check of its project.
 * Vitest never caches them: the validators follow the types a module imports, which its cache key leaves out.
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
