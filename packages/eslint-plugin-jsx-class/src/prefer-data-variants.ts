import type { JSONSchema, TSESLint, TSESTree } from "@typescript-eslint/utils";

import { classTokens, utilityParts } from "./classes.js";
import { attributeName, classOption, expressionOf, ruleMeta, staticString } from "./shared.js";

/** @scope * */
export interface DataVariantOptions {
  classAttribute?: string;
  booleanAttributes?: string[];
}

const booleanExpression = (node: TSESTree.Node | null) => node?.type === "Literal" && typeof node.value === "boolean"
  || node?.type === "UnaryExpression" && node.operator === "!"
  || node?.type === "BinaryExpression" && ["==", "===", "!=", "!==", "<", ">", "<=", ">=", "in", "instanceof"].includes(node.operator);

const isNode = (value: unknown): value is TSESTree.Node =>
  typeof value === "object" && value !== null && "type" in value && typeof value.type === "string";

const walk = (node: TSESTree.Node, source: TSESLint.SourceCode, visit: (node: TSESTree.Node) => void): void => {
  visit(node);
  for (const key of source.visitorKeys[node.type] ?? []) {
    const value: unknown = Reflect.get(node, key);
    if (Array.isArray(value)) {
      for (const child of value) {
        if (isNode(child)) walk(child, source, visit);
      }
    } else if (isNode(value)) walk(value, source, visit);
  }
};

const localFunction = (source: TSESLint.SourceCode, node: TSESTree.Node) => {
  if (node.type !== "CallExpression" || node.callee.type !== "Identifier") return undefined;
  return findLocalFunction(source, node, node.callee.name);
};

const findLocalFunction = (
  source: TSESLint.SourceCode,
  node: TSESTree.CallExpression,
  name: string,
): TSESTree.FunctionDeclaration | TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression | undefined => {
  for (let scope: TSESLint.Scope.Scope | null = source.getScope(node); scope; scope = scope.upper) {
    const definition = scope.variables.find((variable) => variable.name === name)?.defs[0];
    if (!definition) continue;
    if (definition.node.type === "FunctionDeclaration") return definition.node;
    const init = definition.node.type === "VariableDeclarator" ? definition.node.init : undefined;
    return init?.type === "ArrowFunctionExpression" || init?.type === "FunctionExpression" ? init : undefined;
  }
  return undefined;
};

const localValue = (source: TSESLint.SourceCode, node: TSESTree.Node): TSESTree.Expression | null | undefined => {
  if (node.type !== "Identifier") return undefined;
  for (let scope: TSESLint.Scope.Scope | null = source.getScope(node); scope; scope = scope.upper) {
    const definition = scope.variables.find((variable) => variable.name === node.name)?.defs[0];
    if (!definition) continue;
    return definition.node.type === "VariableDeclarator" ? definition.node.init : undefined;
  }
  return undefined;
};

/** @scope * */
export interface StateDiagnostic {
  node: TSESTree.Node;
  message: string;
  edit?: { node: TSESTree.Node; text: string; variant: string; replacement: string };
}

/** @scope * */
export const dataVariantSchema: Record<string, JSONSchema.JSONSchema4> = {
  ...classOption,
  booleanAttributes: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
};

/** @scope * */
export const inspectDataVariants = (source: TSESLint.SourceCode, node: TSESTree.JSXOpeningElement, config: DataVariantOptions = {}) => {
  const options = { classAttribute: "class", booleanAttributes: [], ...config };
  const diagnostics: StateDiagnostic[] = [];
  const types = new Map(options.booleanAttributes.map((name) => [name.replace(/^data-/u, ""), "boolean"]));
  for (const attr of node.attributes) {
    const name = attributeName(attr);
    if (!name?.startsWith("data-")) continue;
    if (attr.type !== "JSXAttribute") continue;
    const expression = expressionOf(attr);
    const kind = !attr.value || booleanExpression(expression) ? "boolean"
      : staticString(expression) !== undefined || expression?.type === "Literal" && typeof expression.value === "number" ? "value"
        : undefined;
    if (kind) types.set(name.slice(5), kind);
  }
  for (const attr of node.attributes) {
    const name = attributeName(attr);
    if (name === "classList") {
      diagnostics.push({ node: attr, message: "Use data-* attributes and static Tailwind variants instead of classList." });
    }
    if (name !== options.classAttribute || attr.type !== "JSXAttribute") continue;
    const reported = new Set();
    const visited = new Set();
    const inspect = (expression: TSESTree.Node) => {
      if (expression.parent?.type === "MemberExpression"
        && expression.parent.property === expression && !expression.parent.computed) return;
      if (["ConditionalExpression", "LogicalExpression", "ObjectExpression"].includes(expression.type)
              || ["IfStatement", "SwitchStatement"].includes(expression.type)
              || expression.type === "TemplateLiteral" && expression.expressions.length) {
        if (!reported.has("conditional")) {
          diagnostics.push({ node: attr, message: "Move class state branches to data-* attributes and static Tailwind variants." });
          reported.add("conditional");
        }
      }
      const fn = localFunction(source, expression);
      if (fn && !visited.has(fn)) {
        visited.add(fn);
        walk(fn.body, source, inspect);
      }
      const valueNode = localValue(source, expression);
      if (valueNode && !visited.has(valueNode)) {
        visited.add(valueNode);
        walk(valueNode, source, inspect);
      }
      const value = staticString(expression);
      if (value === undefined) return;
      for (const token of classTokens(value) ?? []) {
        for (const variant of utilityParts(token)?.variants ?? []) {
          const match = /^(?:not-)?data-\[([^=\]]+)(?:=(.*))?\]$/u.exec(variant);
          if (!match) continue;
          const [, key, comparison] = match;
          const kind = types.get(key);
          const unquoted = comparison?.replace(/^(['"])(.*)\1$/u, "$2");
          const booleanValue = unquoted === "true" || unquoted === "false";
          if ((kind === "boolean" && comparison !== undefined || kind === undefined && booleanValue)
                  && !reported.has(variant)) {
            const raw = source.getText(expression);
            const replacement = `${(unquoted === "false") !== variant.startsWith("not-") ? "not-" : ""}data-[${key}]`;
            const canFix = booleanValue
                    && expression.range[0] >= attr.range[0] && expression.range[1] <= attr.range[1]
                    && raw.includes(`${variant}:`);
            diagnostics.push({
              node: attr,
              message: `Boolean data-${key} must use data-[${key}]: (or not-data-[${key}]:), not equality variants.`,
              ...(canFix ? {
                edit: { node: expression, text: raw.replaceAll(`${variant}:`, `${replacement}:`), variant, replacement },
              } : {}),
            });
            reported.add(variant);
          } else if (kind === "value" && comparison === undefined && !reported.has(variant)) {
            diagnostics.push({ node: attr, message: `Non-boolean data-${key} must use a data-[${key}=value]: variant.` });
            reported.add(variant);
          }
        }
      }
    };
    const root = expressionOf(attr);
    if (root) walk(root, source, inspect);
  }
  return diagnostics;
};

const rule: TSESLint.RuleModule<"conditional", [DataVariantOptions?]> = {
  meta: ruleMeta("Use data attributes and Tailwind variants instead of conditional class expressions.", dataVariantSchema, true),
  create(context) {
    return {
      JSXOpeningElement(node) {
        for (const diagnostic of inspectDataVariants(context.sourceCode, node, context.options[0])) {
          const edit = diagnostic.edit;
          context.report({
            node: diagnostic.node,
            messageId: "conditional",
            data: { message: diagnostic.message },
            ...(edit ? { fix: (fixer: TSESLint.RuleFixer) => fixer.replaceText(edit.node, edit.text) } : {}),
          });
        }
      },
    };

  },
};

/** @scope * */
export default rule;
