import type { JSONSchema, TSESLint, TSESTree } from "@typescript-eslint/utils";

import { attributeName, classOption, expressionOf, hasComments, indentation, ruleMeta, staticString } from "./shared.js";

/** @scope * */
export interface JSXAttributesOptions {
  classAttribute?: string;
  functionName?: string;
  indent?: number;
  classFirst?: boolean;
  singleClassAttribute?: "inline" | "newline";
  multipleAttributes?: "class-inline-when-single-line" | "newline";
}

/** @scope * */
export const jsxAttributesSchema: Record<string, JSONSchema.JSONSchema4> = {
  ...classOption,
  functionName: { type: "string", minLength: 1 },
  indent: { type: "integer", minimum: 1, maximum: 8 },
  classFirst: { type: "boolean" },
  singleClassAttribute: { type: "string", enum: ["inline", "newline"] },
  multipleAttributes: { type: "string", enum: ["class-inline-when-single-line", "newline"] },
};

/** @scope * */
export const layoutAttributes = (
  source: TSESLint.SourceCode,
  node: TSESTree.JSXOpeningElement,
  config: JSXAttributesOptions = {},
  override?: { text: string; base: string; formatted: boolean },
  read: (node: TSESTree.Node) => string = (node) => source.getText(node),
) => {
  const options = {
    classAttribute: "class",
    functionName: "cn",
    indent: 2,
    classFirst: true,
    singleClassAttribute: "inline",
    multipleAttributes: "class-inline-when-single-line",
    ...config,
  };
  if (!node.attributes.length || node.attributes.some((attr) => attr.type === "JSXSpreadAttribute")) return;
  const attrs = node.attributes.filter((attr): attr is TSESTree.JSXAttribute => attr.type === "JSXAttribute");
  const classes = attrs.filter((attr): attr is TSESTree.JSXAttribute =>
    attr.type === "JSXAttribute" && attributeName(attr) === options.classAttribute);
  if (classes.length !== 1 || hasComments(source, node)) return;
  const classAttr = classes[0];
  const classText = override?.text ?? read(classAttr);
  const multiline = classText.includes("\n");
  const base = indentation(source, node);
  const unit = " ".repeat(options.indent);
  const inline = attrs.length === 1 ? options.singleClassAttribute === "inline"
    : options.multipleAttributes === "class-inline-when-single-line" && !multiline;
  const ordered = options.classFirst ? [classAttr, ...attrs.filter((attr) => attr !== classAttr)] : attrs;
  const prefix = source.text.slice(node.range[0], attrs[0].range[0]).trimEnd();
  const eol = source.text.includes("\r\n") ? "\r\n" : "\n";
  const issues: { node: TSESTree.JSXAttribute; message: string }[] = [];
  const expression = expressionOf(classAttr);
  const canReindent = staticString(expression) !== undefined
          || expression?.type === "CallExpression" && expression.callee.type === "Identifier"
          && expression.callee.name === options.functionName
          && expression.arguments.every((arg) => staticString(arg) !== undefined || !source.getText(arg).includes("\n"));
  const rendered = ordered.map((attr, index) => {
    let text = attr === classAttr ? classText : read(attr);
    const attrIndent = index === 0 && inline ? base : base + unit;
    if (text.includes("\n")) {
      const old = attr === classAttr && override ? override.base : indentation(source, attr);
      // Newlines inside tokens may be string/template values, not formatting whitespace.
      const canReindentValue = attr.value?.type === "JSXExpressionContainer"
        && source.getTokens(attr.value.expression).every((token) =>
          !/[\r\n]/u.test(source.getText(token))
          && token.type !== "JSXIdentifier" && token.type !== "JSXText")
        && text.split(/\r?\n/u).slice(1)
          .every((line) => !line.trim() || line.startsWith(old));
      if (attr === classAttr ? !(override?.formatted || canReindent) : !canReindentValue) {
        const name = attributeName(attr);
        const value = expressionOf(attr);
        const detail = attr === classAttr
          ? "Its dynamic class expression cannot be safely reindented."
          : `Its multiline ${value?.type ?? "attribute value"} is not automatically reindented because whitespace may affect templates or embedded JSX.`;
        issues.push({
          node: attr,
          message: `JSX attribute layout requires review: attribute "${name}" at ${attr.loc.start.line}:${attr.loc.start.column + 1} spans multiple lines. ${detail} Manually format this attribute and the opening tag to match the configured class-first layout. No automatic attribute-layout fix was applied.`,
        });
      }
      else {
        text = text.split(/\r?\n/u).map((line, i) => i === 0 ? line : line.trim() ? attrIndent + line.slice(old.length) : "")
          .join(eol);
      }
    }
    return `${index === 0 && inline ? " " : eol + base + unit}${text}`;
  }).join("");
  const closing = attrs.length === 1 && inline ? (node.selfClosing ? " />" : ">") : `${eol}${base}${node.selfClosing ? "/>" : ">"}`;
  const text = prefix + rendered + closing;
  return { text, unsafe: issues.length > 0, issues };
};

const rule: TSESLint.RuleModule<"normalize", [JSXAttributesOptions?]> = {
  meta: ruleMeta("Place class first and format JSX attributes without moving spread attributes.", jsxAttributesSchema, true),
  create(context) {
    return {
      JSXOpeningElement(node) {
        const result = layoutAttributes(context.sourceCode, node, context.options[0]);
        if (!result || result.text === context.sourceCode.getText(node)) return;
        const { text, unsafe } = result;
        if (unsafe) {
          for (const issue of result.issues) {
            context.report({ node: issue.node, messageId: "normalize", data: { message: issue.message } });
          }
          return;
        }
        context.report({
          node,
          messageId: "normalize",
          data: { message: "Normalize class-first JSX attribute layout." },
          fix: (fixer: TSESLint.RuleFixer) => fixer.replaceText(node, text),
        });
      },
    };
  },
};

/** @scope * */
export default rule;
