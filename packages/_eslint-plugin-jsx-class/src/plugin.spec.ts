import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { classTokens, compileGroups, sortTokens, utilityParts } from "./classes.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const plugin = resolve(root, "packages/_eslint-plugin-jsx-class/dist/index.js");
const binary = resolve(root, "node_modules/.bin/oxlint");
const helper = "import { cn } from \"./cn\";\n";

beforeAll(() => {
  const result = spawnSync("pnpm", ["--dir", resolve(root, "packages/_eslint-plugin-jsx-class"), "build"], {
    encoding: "utf8",
    timeout: 60_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${result.stderr}\n${result.stdout}`);
}, 65_000);

interface ClassFormatOptions {
  maxClassLength?: number;
  functionName?: string;
  importSource?: string;
  indent?: number;
  groups?: { name: string; patterns: string[] }[];
  unknownClasses?: "preserve" | "last" | "alphabetical";
  classAttribute?: string;
}

interface OxlintDiagnostic {
  message: string;
}

interface OxlintOutput {
  diagnostics?: OxlintDiagnostic[];
}

const isOxlintOutput = (value: unknown): value is OxlintOutput =>
  typeof value === "object" && value !== null
  && (!("diagnostics" in value) || Array.isArray(value.diagnostics));

const classRule = (options: ClassFormatOptions = {}) => ({
  "jsx-class/class-format": ["warn", { importSource: "./cn", ...options }],
});
const layoutRule = { "jsx-class/jsx-attributes": "warn" };
const stateRule = { "jsx-class/prefer-data-variants": "warn" };
const run = (code: string, rules: Record<string, unknown>, fix = true, extra: Record<string, unknown> = {}, passes = 12) => {
  const directory = mkdtempSync(resolve(tmpdir(), "jsx-class-test-"));
  const file = resolve(directory, "fixture.tsx");
  const config = resolve(directory, "oxlint.json");
  try {
    writeFileSync(file, code);
    writeFileSync(config, JSON.stringify({
      categories: { correctness: "off" },
      jsPlugins: [{ name: "jsx-class", specifier: plugin }],
      rules,
      ...extra,
    }));
    let output: OxlintOutput | undefined;
    const seen = new Set();
    for (let pass = 0; pass < passes; pass++) {
      const before = readFileSync(file, "utf8");
      if (seen.has(before)) throw new Error(`Circular fixes:\n${before}`);
      seen.add(before);
      const result = spawnSync(binary, ["--config", config, "--format", "json", ...(fix ? ["--fix"] : []), file], {
        encoding: "utf8",
        env: { ...process.env, NO_COLOR: "1" },
      });
      if (result.error) throw result.error;
      if (result.status !== 0 && result.status !== 1) throw new Error(`${result.stderr}\n${result.stdout}`);
      try {
        const parsed: unknown = JSON.parse(result.stdout);
        if (!isOxlintOutput(parsed)) throw new Error("Oxlint returned an unexpected JSON result.");
        output = parsed;
      } catch (error) {
        throw new Error(`${result.stderr}\n${result.stdout}`, { cause: error });
      }
      if (!fix || before === readFileSync(file, "utf8")) break;
      if (passes > 1 && pass === passes - 1) throw new Error(`Fixes did not converge within ${passes} passes.`);
    }
    return { code: readFileSync(file, "utf8"), diagnostics: output?.diagnostics ?? [] };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

const runOnce = (code: string, options: Record<string, unknown> = {}, extraRules: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  run(code, { "jsx-class/format": ["warn", { importSource: "./cn", ...options }], ...extraRules }, true, extra, 1);

describe("Tailwind tokens and groups", () => {
  it("preserves brackets, strings, escaped separators, arbitrary variants and negative utilities", () => {
    expect(classTokens("hover:bg-[url('a b:c')] [&:nth-child(2)]:-mt-2 w-[calc(100%_-_2px)]"))
      .toEqual(["hover:bg-[url('a b:c')]", "[&:nth-child(2)]:-mt-2", "w-[calc(100%_-_2px)]"]);
    expect(utilityParts("[&:nth-child(2)]:hover:!-mt-2")).toEqual({
      variants: ["[&:nth-child(2)]", "hover"], base: "mt-2",
    });
    expect(classTokens("bg-[invalid")).toBeUndefined();
  });

  it("uses configured pattern priorities, preserves ties and keeps unknown classes as barriers", () => {
    const groups = compileGroups([{ name: "spacing", patterns: ["^p-", "^m-"] }]);
    expect(sortTokens(["m-2", "p-4", "custom", "m-1", "p-2"], groups))
      .toEqual(["p-4", "m-2", "custom", "p-2", "m-1"]);
    expect(sortTokens(["zebra", "m-2", "alpha"], groups, "alphabetical"))
      .toEqual(["m-2", "alpha", "zebra"]);
  });

  it("maps the reference's interaction/self/child groups to Tailwind utilities", () => {
    expect(sortTokens([
      "text-red-400", "gap-2", "bg-base", "w-4", "cursor-pointer", "items-center", "flex", "p-2",
    ], compileGroups())).toEqual([
      "cursor-pointer", "w-4", "p-2", "bg-base", "flex", "items-center", "gap-2", "text-red-400",
    ]);
  });
});

describe("class-format through Oxlint", () => {
  it("keeps exactly 100 class characters inline and wraps 101, ignoring indentation/JSX length", () => {
    const hundred = `x${"a".repeat(99)}`;
    expect(run(`<button class="${hundred}" />`, classRule()).code).toBe(`<button class="${hundred}" />`);
    const result = run(`<button class="${hundred}a" />`, classRule());
    expect(result.code).toBe(`${helper}<button class={cn(\n  "${hundred}a",\n)} />`);
  });

  it("keeps short existing helper calls inline and uses one argument per group above the limit", () => {
    const code = `${helper}<button class={cn(\n  "flex",\n  "items-center",\n)} />`;
    expect(run(code, classRule()).code).toBe(`${helper}<button class={cn("flex items-center")} />`);
    expect(run(`${helper}<button class={cn("flex p-2 w-20")} />`, classRule({ maxClassLength: 10 })).code)
      .toBe(`${helper}<button class={cn(\n  "w-20",\n  "p-2",\n  "flex",\n)} />`);
  });

  it("supports custom helper, length, indent, groups and import source", () => {
    const result = run("<button class=\"p-2 flex\" />", classRule({
      maxClassLength: 5,
      functionName: "cx",
      indent: 4,
      importSource: "merge-classes",
      groups: [{ name: "layout", patterns: ["^flex$"] }, { name: "spacing", patterns: ["^p-"] }],
    }));
    expect(result.code).toBe("import { cx } from \"merge-classes\";\n<button class={cx(\n    \"flex\",\n    \"p-2\",\n)} />");
    expect(result.diagnostics).toHaveLength(0);
  });

  it("normalizes short expressions and adjacent static arguments without crossing dynamic values", () => {
    const rules = classRule({ groups: [{ name: "a", patterns: ["^a$"] }, { name: "b", patterns: ["^b$"] }] });
    expect(run(`${helper}<div class={cn("b", "a", p.class, "b a")} />`, rules).code)
      .toBe(`${helper}<div class={cn("a b", p.class, "a b")} />`);
    expect(run("<div class={`b a`} />", rules).code).toBe("<div class=\"a b\" />");
  });

  it("keeps equal-rank conflicting utilities in their original relative order", () => {
    const result = run(`${helper}<div class={cn("p-4 p-2")} />`, classRule());
    expect(result.code).toBe(`${helper}<div class={cn("p-4 p-2")} />`);
  });

  it("reports but does not fix new merge semantics or shadowed helper bindings", () => {
    const conflicting = run("<div class=\"p-2 p-4\" />", classRule({ maxClassLength: 3 }));
    expect(conflicting.code).toBe("<div class=\"p-2 p-4\" />");
    expect(conflicting.diagnostics).toHaveLength(1);
    expect(conflicting.diagnostics[0].message).toContain("Introducing the class helper would remove utilities: \"p-2\"");
    const shadowed = run("const Demo = (cn: unknown) => <div class=\"long-utility\" />;", classRule({ maxClassLength: 3 }));
    expect(shadowed.code).not.toContain("import");
    expect(shadowed.diagnostics).toHaveLength(1);
    expect(shadowed.diagnostics[0].message).toContain("Cannot use \"cn\" as a runtime helper");
  });

  it("explains the exact line-height utility lost by sorting the console content classes", () => {
    const code = "<Window.Content class=\"px-2 py-1 text-left font-mono text-xs leading-snug\" ref={body} />";
    const result = run(code, classRule());
    expect(result.code).toBe(code);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0].message).toContain("Sorting changes Tailwind merge precedence: removed \"leading-snug\"");
    expect(result.diagnostics[0].message).toContain("Proposed order: \"leading-snug px-2 py-1 text-left text-xs font-mono\"");
    expect(result.diagnostics[0].message).toContain("No automatic fix was applied.");
  });

  it("explains multiline dynamic arguments instead of reporting an ambiguous warning", () => {
    const code = `${helper}<div class={cn("flex", getClass(\n  p.class\n))} />`;
    const result = run(code, classRule());
    expect(result.code).toBe(code);
    expect(result.diagnostics[0].message).toContain("multiline dynamic argument");
  });
  it("preserves comments, interpolation and malformed bracket syntax", () => {
    for (const code of [
      `${helper}<div class={cn(/* retained */ "p-2 flex")} />`,
      "<div class={`p-2 ${value}`} />",
      "<div class=\"p-2 bg-[invalid\" />",
    ]) expect(run(code, classRule()).code).toBe(code);
  });

  it("escapes JSX attribute entities without double encoding", () => {
    const code = "<div class=\"custom&amp;name flex\" />";
    const rules = classRule({ unknownClasses: "last" });
    const first = run(code, rules).code;
    expect(first).toBe("<div class=\"flex custom&amp;name\" />");
    expect(run(first, rules).code).toBe(first);
  });

  it("preserves directive prologues when inserting the helper import", () => {
    expect(run("\"use client\";\n<div class=\"long-utility\" />", classRule({ maxClassLength: 3 })).code)
      .toBe("\"use client\";\nimport { cn } from \"./cn\";\n<div class={cn(\n  \"long-utility\",\n)} />");
  });

  it("does not use type-only imports as runtime helpers", () => {
    for (const binding of ["import type { cn } from \"./cn\";", "import { type cn } from \"./cn\";"]) {
      const code = `${binding}\n<div class="long-utility" />`;
      const result = run(code, classRule({ maxClassLength: 3 }));
      expect(result.code).toBe(code);
      expect(result.diagnostics).toHaveLength(1);
    }
  });

  it("decodes entities when introducing a helper and preserves CRLF", () => {
    const code = "\"use client\";\r\n<div class=\"custom&amp;name\" />";
    expect(run(code, classRule({ maxClassLength: 3 })).code)
      .toBe("\"use client\";\r\nimport { cn } from \"./cn\";\r\n<div class={cn(\r\n  \"custom&name\",\r\n)} />");
  });

  it("supports a configured attribute and existing helper alias, without adding competing imports", () => {
    const rules = classRule({
      classAttribute: "className",
      functionName: "cx",
      maxClassLength: 3,
      groups: [{ name: "layout", patterns: ["^flex$"] }, { name: "spacing", patterns: ["^p-"] }],
    });
    const code = "import { cn as cx } from \"./cn\";\n<div className=\"p-2 flex\" />";
    expect(run(code, rules).code)
      .toBe("import { cn as cx } from \"./cn\";\n<div className={cx(\n  \"flex\",\n  \"p-2\",\n)} />");
    const collision = "import { other } from \"./cn\";\n<div className=\"p-2 flex\" />";
    const result = run(collision, rules);
    expect(result.code).toBe(collision);
    expect(result.diagnostics).toHaveLength(1);
  });
});

describe("JSX attribute layout through Oxlint", () => {
  it("supports the existing stylistic rule for wrapping multiline JSX arrow bodies", () => {
    const rules = { "@stylistic/jsx-wrap-multilines": ["warn", { arrow: "parens" }] };
    const extra = { jsPlugins: [resolve(root, "packages/_eslint-plugin-jsx-class/node_modules/@stylistic/eslint-plugin/dist/index.js")] };
    const code = "<For>{(axis) => <Axis\n  axis={axis}\n/>}</For>";
    expect(run(code, rules, true, extra, 1).code).toBe("<For>{(axis) => (<Axis\n  axis={axis}\n/>)}</For>");
    const singleLine = "<For>{(axis) => <Axis axis={axis} />}</For>";
    expect(run(singleLine, rules, true, extra, 1).code).toBe(singleLine);
  });

  it("keeps a sole multiline class next to the tag name", () => {
    const code = `${helper}<button\n  class={cn(\n    "long-utility",\n  )}\n/>`;
    expect(run(code, layoutRule).code).toBe(`${helper}<button class={cn(\n  "long-utility",\n)} />`);
  });

  it("moves a static class first and puts other attributes on separate lines", () => {
    expect(run("<button type=\"button\" class=\"flex\" data-other-attrs={true} />", layoutRule).code)
      .toBe("<button class=\"flex\"\n  type=\"button\"\n  data-other-attrs={true}\n/>");
  });

  it("puts multiline class first on a new line when other attributes exist", () => {
    const code = `${helper}<button type="button" class={cn(\n  "flex",\n  "p-2",\n)} disabled />`;
    const expected = `${helper}<button\n  class={cn(\n    "flex",\n    "p-2",\n  )}\n  type="button"\n  disabled\n/>`;
    expect(run(code, layoutRule).code).toBe(expected);
  });

  it("skips spread tags and comments", () => {
    for (const code of [
      "<button {...props} class=\"flex\" type=\"button\" />",
      "<button /* preserve */ type=\"button\" class=\"flex\" />",
    ]) expect(run(code, layoutRule).code).toBe(code);
  });

  it("preserves multiline template values and supports configurable newline layout", () => {
    const code = "<button class=\"flex\" title={`a\n  b`} />";
    expect(run(code, layoutRule).code).toBe(code);
    expect(run("<button class=\"flex\" />", {
      "jsx-class/jsx-attributes": ["warn", { singleClassAttribute: "newline", indent: 4 }],
    }).code).toBe("<button\n    class=\"flex\"\n/>");
  });

  it("preserves TSX type arguments and CRLF", () => {
    expect(run("<Button<string> type=\"button\" class=\"flex\" />", layoutRule).code)
      .toBe("<Button<string> class=\"flex\"\n  type=\"button\"\n/>");
    expect(run("const x = 1;\r\n<button type=\"button\" class=\"flex\" />", layoutRule).code)
      .toBe("const x = 1;\r\n<button class=\"flex\"\r\n  type=\"button\"\r\n/>");
  });

  it("identifies protected multiline attributes in both layout rules", () => {
    for (const rules of [layoutRule, { "jsx-class/format": ["warn", { importSource: "./cn" }] }]) {
      const code = "<div class=\"flex\"\nstyle={{\n  color: `red\nblue`,\n}}\n>";
      const multiline = run(code + "</div>", rules);
      expect(multiline.code).toBe(code + "</div>");
      expect(multiline.diagnostics).toEqual([expect.objectContaining({
        message: expect.stringContaining("attribute \"style\" at 2:1 spans multiple lines. Its multiline ObjectExpression"),
      })]);
      expect(multiline.diagnostics[0].message).toContain("Manually format this attribute");

      const template = run("<button class=\"flex\" title={`a\n  b`} />", rules);
      expect(template.diagnostics[0].message).toContain("attribute \"title\"");
      expect(template.diagnostics[0].message).toContain("TemplateLiteral");
      expect(template.code).toBe("<button class=\"flex\" title={`a\n  b`} />");
    }
  });

  it("moves dynamic classes first without top-level spread in both layout rules", () => {
    for (const rules of [layoutRule, { "jsx-class/format": ["warn", { importSource: "./cn" }] }]) {
      const tags: string[] = [];
      const expected: string[] = [];
      for (const expression of ["p.class", "classes", "getClass()", "cn(\"flex\", getClass())"]) {
        tags.push(`<Axis axis={axis} class={${expression}} inputClass={p.inputClass} />`);
        expected.push(`<Axis class={${expression}}\n  axis={axis}\n  inputClass={p.inputClass}\n/>`);
        for (const spread of [
          `<Axis {...props} axis={axis} class={${expression}} />`,
          `<Axis axis={axis} class={${expression}} {...props} />`,
        ]) {
          tags.push(spread);
          expected.push(spread);
        }
      }
      tags.push("<Axis options={{ ...props }} class={p.class} />");
      expected.push("<Axis class={p.class}\n  options={{ ...props }}\n/>");
      const result = run(`${helper}<>${tags.join("")}</>`, rules, true, {}, 1);
      expect(result.code).toBe(`${helper}<>${expected.join("")}</>`);
      expect(run(result.code, rules, true, {}, 1).code).toBe(result.code);
    }
  });

  it("fixes multiline class and style object layout in one invocation without changing values", () => {
    const code = `${helper}const view = (\n    <div class={cn(\n      "pointer-events-none",\n      "absolute top-1/2 left-1/2 w-(--width) h-(--height) -translate-x-1/2 -translate-y-1/2",\n    )}\n    style={{\n      "--width": \`${"${api.centerSize?.width ?? 0}"}px\`,\n      "--height": \`${"${api.centerSize?.height ?? 0}"}px\`,\n    }}\n    >content</div>\n);`;
    const expected = `${helper}const view = (\n    <div\n      class={cn(\n        "pointer-events-none",\n        "absolute top-1/2 left-1/2 w-(--width) h-(--height) -translate-x-1/2 -translate-y-1/2",\n      )}\n      style={{\n        "--width": \`${"${api.centerSize?.width ?? 0}"}px\`,\n        "--height": \`${"${api.centerSize?.height ?? 0}"}px\`,\n      }}\n    >content</div>\n);`;
    for (const eol of ["\n", "\r\n"]) {
      const result = runOnce(code.replaceAll("\n", eol));
      expect(result.code).toBe(expected.replaceAll("\n", eol));
      const second = runOnce(result.code);
      expect(second.code).toBe(result.code);
      expect(second.diagnostics).toEqual([]);
    }
  });

  it("does not reindent nested multiline strings or embedded JSX in other attributes", () => {
    for (const value of ["{ color: `red\\nblue` }".replace("\\n", "\n"), "<span>first\nsecond</span>", "\"first\\\nsecond\""]) {
      const code = `<div class="flex" style={${value}} />`;
      const result = runOnce(code);
      expect(result.code).toBe(code);
      expect(result.diagnostics.some((item) => item.message.includes("attribute \"style\""))).toBe(true);
    }
  });
});

describe("data variants through Oxlint", () => {
  it("does not resolve noncomputed member names as unrelated local class helpers", () => {
    const code = "const Resizer = () => active ? \"flex\" : \"hidden\"; <div class={styles.Resizer} />";
    expect(run(code, stateRule).diagnostics).toEqual([]);
    expect(run("const key = active ? \"flex\" : \"hidden\"; <div class={styles[key]} />", stateRule).diagnostics)
      .toHaveLength(1);
  });
  it("rejects ternaries, logical classes, class objects, interpolation and classList without unsafe fixes", () => {
    for (const classValue of [
      "active ? \"p-2\" : \"p-4\"",
      "cn(\"flex\", active && \"p-2\")",
      "cn({ \"p-2\": active })",
      "`p-${size}`",
    ]) {
      const code = `<div class={${classValue}} />`;
      const result = run(code, stateRule);
      expect(result.code).toBe(code);
      expect(result.diagnostics).toHaveLength(1);
    }
    expect(run("<div classList={{ active }} />", stateRule).diagnostics).toHaveLength(1);
  });

  it("accepts boolean presence and non-boolean equality variants without changing attributes", () => {
    const code = "<div data-active={active()} data-kind=\"error\" class=\"data-[active]:p-2 not-data-[active]:p-4 data-[kind=error]:text-red-400\" />";
    expect(run(code, stateRule)).toEqual({ code, diagnostics: [] });
  });

  it("reports boolean equality and known non-boolean presence variants", () => {
    expect(run("<div data-active={true} class=\"data-[active=true]:p-2 data-[active=false]:p-4\" />", stateRule, false).diagnostics)
      .toHaveLength(2);
    expect(run("<div data-kind=\"error\" class=\"data-[kind]:p-2\" />", stateRule).diagnostics).toHaveLength(1);
    expect(run("<div data-kind=\"true\" class=\"data-[kind=true]:p-2\" />", stateRule).diagnostics).toHaveLength(0);
    expect(run("<div data-active={p.active} class=\"data-[active=false]:p-2\" />", stateRule).code)
      .toBe("<div data-active={p.active} class=\"not-data-[active]:p-2\" />");
  });

  it("allows configured boolean attributes without TypeScript type inference", () => {
    expect(run("<div class=\"data-[enabled=yes]:p-2\" />", {
      "jsx-class/prefer-data-variants": ["warn", { booleanAttributes: ["enabled"] }],
    }).diagnostics).toHaveLength(1);
    expect(run("<div class=\"data-[enabled='true']:p-2\" />", stateRule).code)
      .toBe("<div class=\"data-[enabled]:p-2\" />");
  });

  it("detects state-dependent local class helpers without changing them", () => {
    const code = "const entryClass = (entry) => { if (entry.ok) return \"text-green-400\"; return \"text-red-400\"; }; <div class={entryClass(entry)} />";
    const result = run(code, stateRule);
    expect(result.code).toBe(code);
    expect(result.diagnostics).toHaveLength(1);
  });

  it("detects state hidden in local class constants", () => {
    const code = "const classes = active ? \"flex\" : \"hidden\"; <div class={classes} />";
    expect(run(code, stateRule).diagnostics).toHaveLength(1);
  });
});

describe("combined fixes", () => {
  it("fixes boolean variants and moves a configured helper with caller classes ahead of state attributes", () => {
    const code = `${helper}<Button\n  data-open={logConsole.state.open}\n  class={cn("p-0.5 hover:bg-main/10 rounded text-main/70 data-[open=true]:text-accent", p.class)}\n  title={logConsole.state.open ? "Close" : "Open"}\n  onApply={() => logConsole.toggle()}\n/>`;
    const rules = { ...classRule(), ...layoutRule, ...stateRule };
    const first = run(code, rules);
    expect(first.diagnostics).toEqual([]);
    expect(first.code).toContain("<Button class={cn(\"");
    expect(first.code).toContain("data-[open]:text-accent");
    expect(first.code).not.toContain("data-[open=true]");
    expect(first.code).toContain("\", p.class)}\n  data-open={logConsole.state.open}");
    expect(run(first.code, rules).code).toBe(first.code);
  });

  describe("single-invocation coordinated fixes", () => {
    it("reports only changed JSX ranges while retaining the coordinated file fix", () => {
      const prefix = "const unrelated = 1;\n";
      const first = "<Axis axis={axis} class={p.class} />";
      const second = "<Axis axis={other} class={p.class} />";
      const code = `${prefix}<>${first}${second}</>;`;
      const rules = { "jsx-class/format": "warn" };
      const result = run(code, rules, false);
      expect(result.diagnostics).toHaveLength(2);
      for (const [index, tag] of [first, second].entries()) {
        expect(result.diagnostics[index]).toEqual(expect.objectContaining({
          labels: [expect.objectContaining({
            span: expect.objectContaining({ offset: code.indexOf(tag), length: tag.length }),
          })],
        }));
      }
      const fixed = runOnce(code);
      expect(fixed.code).toContain("<Axis class={p.class}\n");
      expect(runOnce(fixed.code)).toEqual({ code: fixed.code, diagnostics: [] });

      const arrow = `${prefix}const f = () => <div\n/>;`;
      const arrowResult = run(arrow, {
        "jsx-class/format": ["warn", { arrowBodyParens: "multiline-new-line" }],
      }, false);
      expect(arrowResult.diagnostics).toEqual([expect.objectContaining({
        labels: [expect.objectContaining({
          span: expect.objectContaining({ offset: arrow.indexOf("<div"), length: "<div\n/>".length }),
        })],
      })]);
    });

    const stable = (code: string, options: Record<string, unknown> = {}) => {
      const first = runOnce(code, options);
      const second = runOnce(first.code, options);
      expect(second.code).toBe(first.code);
      expect(second.diagnostics).toEqual([]);
      return first.code;
    };

    it("wraps JSX made multiline by attribute layout in the same invocation", () => {
      const code = "<For>{(axis) => <Axis axis={axis} class={p.class} inputClass={p.inputClass} />}</For>";
      expect(stable(code, { arrowBodyParens: "multiline-new-line" }))
        .toBe("<For>{(axis) => (\n  <Axis class={p.class}\n    axis={axis}\n    inputClass={p.inputClass}\n  />\n)}</For>");
      expect(stable("<For>{() => <span />}</For>", { arrowBodyParens: "multiline-new-line" }))
        .toBe("<For>{() => <span />}</For>");
      expect(stable("const f = () => <div\n/>;")).toBe("const f = () => <div\n/>;");
    });

    it("wraps class-content changes with imports, custom indentation and CRLF", () => {
      const code = "const f = () => <div class=\"flex p-2\" />;";
      const options = { arrowBodyParens: "multiline-new-line", maxClassLength: 5, indent: 4 };
      const expected = "import { cn } from \"./cn\";\nconst f = () => (\n    <div class={cn(\n        \"p-2\",\n        \"flex\",\n    )} />\n);";
      expect(stable(code, options)).toBe(expected);
      expect(stable(code + "\r\n", options)).toBe(expected.replaceAll("\n", "\r\n") + "\r\n");
    });

    it("normalizes existing parentheses and preserves nested arrow edits and fragments", () => {
      const options = { arrowBodyParens: "multiline-new-line" };
      expect(stable("const f = () => (<div\n/>);", options))
        .toBe("const f = () => (\n  <div\n  />\n);");
      const nested = stable("const f = () => <><For>{() => <Axis axis={axis} class={p.class} />}</For></>;", options);
      expect(nested).toContain("const f = () => (\n  <>");
      expect(nested).toContain("{() => (\n    <Axis");
      expect(nested).toContain("class={p.class}");
    });

    it("preserves multiline template and JSX text values when wrapping arrow bodies", () => {
      const options = { arrowBodyParens: "multiline-new-line" };
      const code = "const f = () => <div title={`first\nsecond`}>first\nsecond</div>;";
      const result = stable(code, options);
      expect(result).toContain("`first\nsecond`");
      expect(result).toContain(">first\nsecond</div>");
      const comments = "const f = () => (/* keep */ <div\n/>);";
      const first = runOnce(comments, options);
      expect(first.code).toBe(comments);
      expect(first.diagnostics.some((item) => item.message.includes("comments between"))).toBe(true);
    });

    it("normalizes every boolean variant, sorts, wraps and moves class in one invocation", () => {
      const code = `${helper}<Button\n  data-open={state.open}\n  data-ok={state.ok}\n  class={cn("p-2 flex data-[open=true]:text-main data-[ok=false]:bg-red-400", p.class)}\n  title="Console"\n/>`;
      const result = stable(code, { maxClassLength: 20 });
      expect(result).not.toContain("=true]");
      expect(result).not.toContain("=false]");
      expect(result).toContain("<Button\n  class={cn(\n");
      expect(result).toContain("not-data-[ok]:bg-red-400");
      expect(result).toContain("data-[open]:text-main");
      expect(result).toContain("  )}\n  data-open={state.open}");
    });

    it("uses the normalized length to choose inline class-first layout", () => {
      const code = `${helper}<Button data-open={open()} class={cn("data-[open=true]:p-2")} />`;
      expect(stable(code, { maxClassLength: 17 }))
        .toBe(`${helper}<Button class={cn("data-[open]:p-2")}\n  data-open={open()}\n/>`);
    });

    it("honors configured grouping and attribute layout in the coordinated rule", () => {
      const result = stable("<div type=\"button\" className=\"p-2 flex\" />", {
        maxClassLength: 5,
        functionName: "cx",
        classAttribute: "className",
        indent: 4,
        groups: [
          { name: "layout", patterns: ["^flex$"] },
          { name: "spacing", patterns: ["^p-"] },
        ],
      });
      expect(result).toBe("import { cx } from \"./cn\";\n<div\n    className={cx(\n        \"flex\",\n        \"p-2\",\n    )}\n    type=\"button\"\n/>");
    });

    it("adds a missing helper import once while formatting multiple tags", () => {
      const code = "<section><button type=\"button\" class=\"flex p-2 text-main\" /><button type=\"button\" class=\"grid m-2 text-red-400\" /></section>";
      const result = stable(code, { maxClassLength: 10 });
      expect(result.match(/import \{ cn \}/gu)).toHaveLength(1);
      expect(result.match(/class=\{cn\(/gu)).toHaveLength(2);
      expect(result).toContain("<button\n  class={cn(");
    });

    it("keeps a sole wrapped class inline with the tag and supports CRLF and custom options", () => {
      const result = stable("\"use client\";\r\n<button className=\"p-2 flex\" />", {
        functionName: "cx", classAttribute: "className", maxClassLength: 5, indent: 4,
      });
      expect(result).toContain("import { cx } from \"./cn\";\r\n");
      expect(result).toContain("<button className={cx(\r\n    \"p-2\",\r\n    \"flex\",\r\n)} />");
    });

    it("keeps spread attribute layout while fixing class content", () => {
      const code = `${helper}<Button {...props} data-open={open()} class={cn("data-[open=true]:p-2 flex")} />`;
      const result = stable(code);
      expect(result).toBe(`${helper}<Button {...props} data-open={open()} class={cn("data-[open]:p-2 flex")} />`);
    });

    it("normalizes variants even when class ordering requires review", () => {
      const code = "<div data-open={open()} class=\"px-2 text-xs leading-snug data-[open=true]:bg-base\" />";
      const result = runOnce(code);
      expect(result.code).toContain("data-[open]:bg-base");
      expect(result.code).toContain("text-xs leading-snug");
      const second = runOnce(result.code);
      expect(second.code).toBe(result.code);
      expect(second.diagnostics.some((item) => item.message.includes("removed \"leading-snug\""))).toBe(true);
    });

    it("moves dynamic classes while retaining comment exclusions and safe variants", () => {
      const code = "<><Button value={next()} class={getClass()} /><Button /* preserved */ data-open={open()} class=\"data-[open=true]:p-2\" /></>";
      const first = runOnce(code);
      expect(first.code).toBe("<><Button class={getClass()}\n  value={next()}\n/><Button /* preserved */ data-open={open()} class=\"data-[open]:p-2\" /></>");
      expect(runOnce(first.code).code).toBe(first.code);
    });

    it("preserves nested JSX edits inside attributes when formatting an outer tag", () => {
      const code = `${helper}<Outer label={<Inner data-open={open()} class="data-[open=true]:p-2 flex" />} class="text-main" />`;
      const first = runOnce(code);
      expect(first.code).toContain("data-[open]:p-2");
      expect(first.code).not.toContain("=true]");
      expect(runOnce(first.code).code).toBe(first.code);
    });

    it("is stable with existing stylistic indentation rules after one invocation", () => {
      const rules = {
        "@stylistic/indent": ["warn", 2, {
          ignoredNodes: ["TSTypeParameterInstantiation", "TSUnionType", "TSIntersectionType"], SwitchCase: 1,
        }],
        "@stylistic/comma-dangle": ["warn", "always-multiline"],
        "@stylistic/quotes": ["warn", "double"],
      };
      const extra = { jsPlugins: [
        { name: "jsx-class", specifier: plugin },
        resolve(root, "packages/_eslint-plugin-jsx-class/node_modules/@stylistic/eslint-plugin/dist/index.js"),
      ] };
      const code = `${helper}const Demo = () => (\n  <section>\n    <Button type="button" class="flex p-2 data-[open=true]:text-main" data-open={state.open} />\n  </section>\n);`;
      const first = runOnce(code, { maxClassLength: 12 }, rules, extra);
      const second = runOnce(first.code, { maxClassLength: 12 }, rules, extra);
      expect(second).toEqual({ code: first.code, diagnostics: [] });

      const arrowCode = "<For>\n  {(axis) => <Axis axis={axis} class={p.class} />}\n</For>;\n";
      const options = { arrowBodyParens: "multiline-new-line" };
      const arrowFirst = runOnce(arrowCode, options, rules, extra);
      expect(arrowFirst.code).toContain("{(axis) => (\n    <Axis");
      expect(runOnce(arrowFirst.code, options, rules, extra))
        .toEqual({ code: arrowFirst.code, diagnostics: [] });
    });
  });

  it("fixes stacked and negated boolean variants without changing state attributes or string-valued states", () => {
    const code = "<div data-open={open()} data-kind=\"true\" class=\"hover:data-[open=true]:p-2 not-data-[open=false]:p-4 data-[kind=true]:text-main\" />";
    expect(run(code, stateRule).code)
      .toBe("<div data-open={open()} data-kind=\"true\" class=\"hover:data-[open]:p-2 data-[open]:p-4 data-[kind=true]:text-main\" />");
  });

  it("converges with the repository stylistic indent/comma/quotes rules", () => {
    const rules = {
      ...classRule({ maxClassLength: 12 }),
      ...layoutRule,
      ...stateRule,
      "@stylistic/indent": ["warn", 2, {
        ignoredNodes: ["TSTypeParameterInstantiation", "TSUnionType", "TSIntersectionType"], SwitchCase: 1,
      }],
      "@stylistic/comma-dangle": ["warn", "always-multiline"],
      "@stylistic/quotes": ["warn", "double"],
    };
    const extra = { jsPlugins: [
      { name: "jsx-class", specifier: plugin },
      resolve(root, "packages/_eslint-plugin-jsx-class/node_modules/@stylistic/eslint-plugin/dist/index.js"),
    ] };
    const code = "<section><button type=\"button\" class=\"flex p-2 pointer-events-auto text-red-400\" /></section>";
    const first = run(code, rules, true, extra);
    expect(first.diagnostics).toEqual([]);
    const second = run(first.code, rules, true, extra);
    expect(second).toEqual(first);
  });

  it("formats static classes on spread tags while leaving attribute layout alone", () => {
    const result = run("<button {...props} type=\"button\" class=\"custom flex\" />", {
      ...classRule({ unknownClasses: "last" }), ...layoutRule,
    });
    expect(result.code).toBe("<button {...props} type=\"button\" class=\"flex custom\" />");
  });

  it("converges with nested TSX indentation and preserves dynamic argument boundaries", () => {
    const code = `${helper}const Demo = () => (\n  <section>\n    <button type="button" class={cn("text-main pointer-events-auto p-2 flex", p.class)} />\n  </section>\n);`;
    const rules = { ...classRule({ maxClassLength: 15 }), ...layoutRule };
    const first = run(code, rules);
    expect(first.diagnostics).toEqual([]);
    expect(run(first.code, rules).code).toBe(first.code);
    expect(first.code).toContain("      \"pointer-events-auto\",");
    expect(first.code).toContain("      p.class,");
  });
});

describe("nested tags through Oxlint", () => {
  const nested = (code: string) => run(code, { "jsx-class/format": ["warn", { importSource: "./cn", nestedTags: "new-line" }] });

  it("puts a tag nested on its parent's lines on its own line, one unit deeper", () => {
    const code = "const a = (\n  <Title><span>\n    <b>x</b>\n  </span></Title>\n);\n";
    const fixed = nested(code);
    expect(fixed.code).toBe("const a = (\n  <Title>\n    <span>\n      <b>x</b>\n    </span>\n  </Title>\n);\n");
    expect(fixed.diagnostics).toEqual([]);
  });

  it("separates tags nested several deep and after a multiline opening tag", () => {
    const code = "const a = (\n  <A\n    x={1}\n  ><B><C>\n    y\n  </C></B></A>\n);\n";
    expect(nested(code).code).toBe("const a = (\n  <A\n    x={1}\n  >\n    <B>\n      <C>\n        y\n      </C>\n    </B>\n  </A>\n);\n");
  });

  it("keeps single-line elements, expressions, whitespace between tags and multiline strings", () => {
    const inline = "const a = <A><B /></A>;\n";
    expect(nested(inline).code).toBe(inline);
    const expression = "const a = (\n  <A>{(x) => (\n    <B />\n  )}</A>\n);\n";
    expect(nested(expression).code).toBe(expression);
    const spaced = "const a = (\n  <A> <B />\n  </A>\n);\n";
    expect(nested(spaced).code).toBe(spaced);
    const afterText = "const a = (\n  <label>Input <input\n    x={1}\n  /></label>\n);\n";
    expect(nested(afterText).code).toBe(afterText);
    const template = "const a = (\n  <A><B x={`1\n2`} />\n  </A>\n);\n";
    expect(nested(template).code).toBe("const a = (\n  <A>\n    <B x={`1\n2`} />\n  </A>\n);\n");
  });

  it("is off by default", () => {
    const code = "const a = (\n  <A><B>\n  </B></A>\n);\n";
    expect(runOnce(code).code).toBe(code);
  });
});
