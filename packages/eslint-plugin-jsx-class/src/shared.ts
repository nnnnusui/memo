import type { JSONSchema, TSESLint, TSESTree } from "@typescript-eslint/utils";

type JSXAttributeLike = TSESTree.JSXAttribute | TSESTree.JSXSpreadAttribute;

/** @scope * */
export const groupSchema: JSONSchema.JSONSchema4 = {
  type: "array",
  items: {
    type: "object",
    properties: {
      name: { type: "string", minLength: 1 },
      patterns: { type: "array", items: { type: "string" }, minItems: 1 },
    },
    required: ["name", "patterns"],
    additionalProperties: false,
  },
};

/** @scope * */
export const attributeName = (node: JSXAttributeLike): string | undefined =>
  node.type === "JSXAttribute" && node.name.type === "JSXIdentifier" ? node.name.name : undefined;

/** @scope * */
export const expressionOf = (attribute: TSESTree.JSXAttribute): TSESTree.Node | null =>
  attribute.value?.type === "JSXExpressionContainer" ? attribute.value.expression : attribute.value;

/** @scope * */
export const staticString = (node: TSESTree.Node | null | undefined): string | undefined => {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked ?? undefined;
  return undefined;
};

/** @scope * */
export const hasComments = (source: TSESLint.SourceCode, node: TSESTree.Node): boolean =>
  source.getAllComments().some((comment) => comment.range[0] >= node.range[0] && comment.range[1] <= node.range[1]);

/** @scope * */
export const indentation = (source: TSESLint.SourceCode, node: TSESTree.Node): string =>
  source.text.slice(source.text.lastIndexOf("\n", node.range[0] - 1) + 1, node.range[0]).match(/^[\t ]*/u)?.[0] ?? "";

/** @scope * */
export const encodeAttribute = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("\"", "&quot;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;");

/** @scope * */
export const ruleMeta = (description: string, schema: Record<string, JSONSchema.JSONSchema4>, fixable = false): TSESLint.RuleMetaData<"normalize" | "conditional"> => ({
  type: "layout",
  docs: { description },
  messages: { normalize: "{{message}}", conditional: "{{message}}" },
  ...(fixable ? { fixable: "code" } : {}),
  schema: [{ type: "object", properties: schema, additionalProperties: false }],
});

/** @scope * */
export const classOption = { classAttribute: { type: "string", minLength: 1 } } satisfies Record<string, JSONSchema.JSONSchema4>;
