import type { JSONSchema, TSESLint, TSESTree } from "@typescript-eslint/utils";
import { decodeHTMLStrict } from "entities";

import { classTokens, compileGroups, groupedLines, mergeRiskReason, sortTokens, type GroupDefinition, type UnknownClassBehavior } from "./classes.js";
import { attributeName, classOption, encodeAttribute, expressionOf, groupSchema, hasComments, indentation, ruleMeta, staticString } from "./shared.js";

/** @scope * */
export interface ClassFormatOptions {
  classAttribute?: string;
  maxClassLength?: number;
  functionName?: string;
  importSource?: string;
  groups?: GroupDefinition[];
  unknownClasses?: UnknownClassBehavior;
  indent?: number;
}

type Chunk = { tokens: string[] } | { raw: string };
type HelperImports = { edits: { range: readonly [number, number]; text: string }[] } | undefined;

const findVariable = (source: TSESLint.SourceCode, node: TSESTree.Node, name: string) => {
  for (let scope: TSESLint.Scope.Scope | null = source.getScope(node); scope; scope = scope.upper) {
    const variable = scope.variables.find((item) => item.name === name);
    if (variable) return variable;
  }
  return undefined;
};

const importFor = (
  source: TSESLint.SourceCode,
  node: TSESTree.Node,
  options: ClassFormatOptions & { functionName: string },
): HelperImports => {
  const { functionName, importSource } = options;
  const variable = findVariable(source, node, functionName);
  if (variable) {
    const definition = variable.defs[0];
    const imported = definition?.node;
    if (definition?.type === "ImportBinding" && imported?.type === "ImportSpecifier"
      && definition.parent.type === "ImportDeclaration"
      && imported.importKind !== "type" && definition.parent.importKind !== "type"
      && (!importSource || definition.parent.source.value === importSource)) return { edits: [] };
    return undefined;
  }
  if (!importSource) return undefined;
  const imports = source.ast.body.filter((item) => item.type === "ImportDeclaration");
  // Do not add a competing import or change comments on an existing declaration.
  if (imports.some((item) => item.source.value === importSource)) return undefined;
  const directives = [];
  for (const statement of source.ast.body) {
    if (statement.type !== "ExpressionStatement" || typeof statement.directive !== "string") break;
    directives.push(statement);
  }
  const last = imports.at(-1) ?? directives.at(-1);
  const at = last?.range[1] ?? source.ast.body[0]?.range[0] ?? 0;
  const eol = source.text.includes("\r\n") ? "\r\n" : "\n";
  const text = `${last ? eol : ""}import { ${functionName} } from ${JSON.stringify(importSource)};${last ? "" : eol}`;
  return { edits: [{ range: [at, at], text }] };
};

/** @scope * */
export const classFormatSchema: Record<string, JSONSchema.JSONSchema4> = {
  ...classOption,
  maxClassLength: { type: "integer", minimum: 1 },
  functionName: { type: "string", pattern: "^[A-Za-z_$][A-Za-z0-9_$]*$" },
  importSource: { type: "string", minLength: 1 },
  groups: groupSchema,
  unknownClasses: { type: "string", enum: ["preserve", "last", "alphabetical"] },
  indent: { type: "integer", minimum: 1, maximum: 8 },
};

/** @scope * */
export const formatClass = (
  source: TSESLint.SourceCode,
  node: TSESTree.JSXAttribute,
  config: ClassFormatOptions = {},
  normalize: (value: string) => string = (value) => value,
  base = indentation(source, node),
  read: (node: TSESTree.Node) => string = (node) => source.getText(node),
) => {
  const options = {
    classAttribute: "class",
    maxClassLength: 100,
    functionName: "cn",
    unknownClasses: "preserve" as const,
    indent: 2,
    ...config,
  };
  const groups = compileGroups(options.groups);
  if (attributeName(node) !== options.classAttribute || hasComments(source, node)) return;
  const expression = expressionOf(node);
  const direct = node.value?.type === "Literal"
    ? decodeHTMLStrict(source.getText(node.value).slice(1, -1))
    : staticString(expression);
  const call = expression?.type === "CallExpression" && expression.callee.type === "Identifier"
      && expression.callee.name === options.functionName ? expression : undefined;
  if (direct === undefined && !call) return;
  const args = direct === undefined && call ? call.arguments : expression ? [expression] : [];
  const chunks: Chunk[] = [];
  let tokens: string[] = [];
  const reasons = [];
  const flush = () => {
    if (!tokens.length) return;
    const sorted = sortTokens(tokens, groups, options.unknownClasses);
    const risk = mergeRiskReason(tokens, sorted, direct !== undefined && tokens.join(" ").length > options.maxClassLength);
    if (risk) reasons.push(risk);
    chunks.push({ tokens: sorted });
    tokens = [];
  };
  for (const arg of args) {
    const original = direct !== undefined ? direct : staticString(arg);
    if (original === undefined) {
      flush();
      chunks.push({ raw: read(arg) });
    } else {
      const next = classTokens(normalize(original));
      if (!next) return;
      tokens.push(...next);
    }
  }
  flush();
  const length = chunks.flatMap((chunk) => "tokens" in chunk ? chunk.tokens : []).join(" ").length;
  const multiline = length > options.maxClassLength || chunks.some((chunk) => "raw" in chunk && chunk.raw.includes("\n"));
  const needsHelper = Boolean(call) || multiline;
  const imports = direct !== undefined && needsHelper ? importFor(source, node, options) : { edits: [] };
  const unit = " ".repeat(options.indent);
  const eol = source.text.includes("\r\n") ? "\r\n" : "\n";
  const lines = chunks.flatMap((chunk) => "tokens" in chunk
    ? (multiline ? groupedLines(chunk.tokens, groups, options.maxClassLength) : [chunk.tokens.join(" ")]).map((line) => JSON.stringify(line))
    : [chunk.raw]);
  let value;
  if (!needsHelper) {
    value = `"${encodeAttribute(chunks.flatMap((chunk) => "tokens" in chunk ? chunk.tokens : []).join(" "))}"`;
  } else if (multiline) {
    value = `{${options.functionName}(${eol}${lines.map((line) => `${base}${unit}${line},`).join(eol)}${eol}${base})}`;
  } else value = `{${options.functionName}(${lines.join(", ")})}`;
  const text = `${options.classAttribute}=${value}`;
  if (imports === undefined) {
    reasons.push(`Cannot use ${JSON.stringify(options.functionName)} as a runtime helper: its binding/import is unavailable, shadowed, type-only, or conflicts with importSource. Check functionName and importSource.`);
  }
  if (chunks.some((chunk) => "raw" in chunk && chunk.raw.includes("\n"))) {
    reasons.push("A multiline dynamic argument cannot be reindented safely; format it manually.");
  }
  return { text, edits: imports?.edits ?? [], reasons, multiline };
};

/** @scope * */
const rule: TSESLint.RuleModule<"normalize", [ClassFormatOptions?]> = {
  meta: ruleMeta("Sort and group Tailwind classes, using a configured helper above the length threshold.", classFormatSchema, true),
  create(context) {
    const options = {
      classAttribute: "class",
      maxClassLength: 100,
      functionName: "cn",
      unknownClasses: "preserve" as const,
      indent: 2,
      ...context.options[0],
    };
    const source = context.sourceCode;
    return {
      JSXAttribute(node: TSESTree.JSXAttribute) {
        const result = formatClass(source, node, options);
        if (!result) return;
        const { text, edits, reasons } = result;
        if (text === source.getText(node)) return;
        const canFix = reasons.length === 0;
        context.report({
          node,
          messageId: "normalize",
          data: { message: canFix ? "Normalize Tailwind class order and grouping." : `Class formatting requires review. ${reasons.join(" ")} No automatic fix was applied.` },
          ...(canFix ? {
            fix(fixer: TSESLint.RuleFixer) {
              return [
                fixer.replaceText(node, text),
                ...edits.map((edit) => fixer.replaceTextRange(edit.range, edit.text)),
              ];
            },
          } : {}),
        });
      },
    };
  },
};

export default rule;
