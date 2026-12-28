import type { TSESLint, TSESTree } from "@typescript-eslint/utils";

import { classFormatSchema, formatClass, type ClassFormatOptions } from "./class-format.js";
import { jsxAttributesSchema, layoutAttributes, type JSXAttributesOptions } from "./jsx-attributes.js";
import { dataVariantSchema, inspectDataVariants, type DataVariantOptions } from "./prefer-data-variants.js";
import { attributeName, indentation, ruleMeta } from "./shared.js";

type Options = ClassFormatOptions & JSXAttributesOptions & DataVariantOptions & {
  arrowBodyParens?: "off" | "multiline-new-line";
  /** `new-line` puts a tag nested in a multiline element on its own line, apart from the parent's tags. */
  nestedTags?: "off" | "new-line";
};
type Edit = { range: readonly [number, number]; text: string };

const rule: TSESLint.RuleModule<"normalize", [Options?]> = {
  meta: ruleMeta("Normalize JSX classes, data variants and attribute layout in one coordinated fix.", {
    ...jsxAttributesSchema,
    ...classFormatSchema,
    ...dataVariantSchema,
    arrowBodyParens: { type: "string", enum: ["off", "multiline-new-line"] },
    nestedTags: { type: "string", enum: ["off", "new-line"] },
  }, true),
  create(context) {
    const source = context.sourceCode;
    const options = context.options[0] ?? {};
    const edits: Edit[] = [];
    const imports = new Map<number, Edit>();
    const read = (node: TSESTree.Node) => {
      let text = source.getText(node);
      const inside = edits.filter((edit) => edit.range[0] >= node.range[0] && edit.range[1] <= node.range[1]);
      for (const edit of inside.sort((a, b) => b.range[0] - a.range[0])) {
        text = text.slice(0, edit.range[0] - node.range[0]) + edit.text + text.slice(edit.range[1] - node.range[0]);
      }
      return text;
    };
    const replace = (node: TSESTree.Node, text: string) => {
      if (text === read(node)) return;
      // Child tags and literal edits have already been folded into this replacement.
      for (let i = edits.length - 1; i >= 0; i--) {
        const edit = edits[i];
        if (edit.range[0] >= node.range[0] && edit.range[1] <= node.range[1]) edits.splice(i, 1);
      }
      edits.push({ range: node.range, text });
    };
    const review = (node: TSESTree.Node, message: string) => context.report({
      node, messageId: "normalize", data: { message },
    });
    const eol = source.text.includes("\r\n") ? "\r\n" : "\n";
    const unit = " ".repeat(options.indent ?? 2);
    /** Indents every line of a node's text but the first by one unit, except inside multiline strings and comments. */
    const indentInner = (node: TSESTree.Node, text: string) => {
      const protectedRanges: [number, number][] = [];
      for (const token of source.getTokens(node, { includeComments: true })) {
        if (token.type !== "Template" && token.type !== "String" && token.type !== "Block") continue;
        const value = source.getText(token);
        if (!value.includes("\n")) continue;
        let offset = text.indexOf(value);
        while (offset !== -1) {
          protectedRanges.push([offset, offset + value.length]);
          offset = text.indexOf(value, offset + value.length);
        }
      }
      let offset = 0;
      return text.split(/(?<=\n)/u).map((line, index) => {
        const start = offset;
        offset += line.length;
        if (index === 0 || !line.trim()) return line;
        if (protectedRanges.some(([from, to]) => start > from && start < to)) return line;
        return unit + line;
      })
        .join("");
    };
    /** The first or last child that is not whitespace-only text. */
    const edgeChild = (node: TSESTree.JSXElement | TSESTree.JSXFragment, edge: "first" | "last") => {
      const children = node.children.filter((child) => child.type !== "JSXText" || child.value.trim());
      return edge === "first" ? children[0] : children.at(-1);
    };
    const isTag = (node: TSESTree.Node | undefined): node is TSESTree.JSXElement | TSESTree.JSXFragment =>
      node?.type === "JSXElement" || node?.type === "JSXFragment";
    const startsLine = (node: TSESTree.Node) =>
      !source.text.slice(source.text.lastIndexOf("\n", node.range[0] - 1) + 1, node.range[0]).trim();
    const nestTags = (node: TSESTree.JSXElement | TSESTree.JSXFragment) => {
      if (options.nestedTags !== "new-line") return;
      if (node.loc.start.line === node.loc.end.line) return;
      const opening = node.type === "JSXElement" ? node.openingElement : node.openingFragment;
      const closing = node.type === "JSXElement" ? node.closingElement : node.closingFragment;
      if (!closing) return;
      const base = indentation(source, node);
      // Only adjacent tags: whitespace between tags on one line is rendered, and would be lost on a new line.
      const first = edgeChild(node, "first");
      const front = isTag(first) && first.range[0] === opening.range[1] ? first : undefined;
      const last = edgeChild(node, "last");
      // A last tag after text on its line stays there; moving only the parent's closing tag would split that line.
      const back = isTag(last) && last.range[1] === closing.range[0] && (last === front || startsLine(last)) ? last : undefined;
      // A front child's lines were indented from the parent's line; on its own line, they are one unit deeper.
      if (front) replace(front, `${eol}${base}${unit}${indentInner(front, read(front))}`);
      if (back) replace(back, `${read(back)}${eol}${base}`);
    };
    return {
      "JSXElement:exit": nestTags,
      "JSXFragment:exit": nestTags,
      "ArrowFunctionExpression:exit"(node: TSESTree.ArrowFunctionExpression) {
        if (options.arrowBodyParens !== "multiline-new-line") return;
        const body = node.body;
        if (body.type !== "JSXElement" && body.type !== "JSXFragment") return;
        const text = read(body);
        if (!text.includes("\n")) return;
        const before = source.getTokenBefore(body);
        const after = source.getTokenAfter(body);
        const parenthesized = before?.value === "(" && after?.value === ")";
        const base = indentation(source, node);
        const target = base + unit;
        const old = indentation(source, body);
        // Preserve multiline literal/JSX text and comment contents while shifting syntax lines.
        const protectedRanges: [number, number][] = [];
        for (const token of source.getTokens(body, { includeComments: true })) {
          const value = source.getText(token);
          if (!value.includes("\n") || !value.trim()) continue;
          let offset = text.indexOf(value);
          while (offset !== -1) {
            protectedRanges.push([offset, offset + value.length]);
            offset = text.indexOf(value, offset + value.length);
          }
        }
        let offset = 0;
        const lines = text.split(/(?<=\n)/u).map((line, index) => {
          const start = offset;
          offset += line.length;
          if (index === 0) return target + line;
          if (protectedRanges.some(([from, to]) => start > from && start < to)) return line;
          return line.startsWith(old) ? target + line.slice(old.length) : line;
        })
          .join("");
        if (parenthesized) {
          const leading = source.text.slice(before.range[1], body.range[0]);
          const trailing = source.text.slice(body.range[1], after.range[0]);
          if (leading.trim() || trailing.trim()) {
            review(body, "Arrow JSX parentheses require review: comments between the parentheses and JSX must be preserved. Manually place the JSX and closing parenthesis on separate lines.");
            return;
          }
          const replacement = `(${eol}${lines}${eol}${base})`;
          const original = source.text.slice(before.range[0], after.range[1]);
          // Fold body edits into the surrounding parentheses without overlapping replacements.
          if (replacement !== original) {
            for (let i = edits.length - 1; i >= 0; i--) {
              if (edits[i].range[0] >= body.range[0] && edits[i].range[1] <= body.range[1]) edits.splice(i, 1);
            }
            edits.push({ range: [before.range[0], after.range[1]], text: replacement });
          }
        } else replace(body, `(${eol}${lines}${eol}${base})`);
      },
      "JSXOpeningElement:exit"(node: TSESTree.JSXOpeningElement) {
        const diagnostics = inspectDataVariants(source, node, options);
        const normalizations = new Map<string, string>();
        for (const diagnostic of diagnostics) {
          if (!diagnostic.edit) {
            review(diagnostic.node, diagnostic.message);
            continue;
          }
          const { node: literal, variant, replacement } = diagnostic.edit;
          normalizations.set(variant, replacement);
          replace(literal, read(literal).replaceAll(`${variant}:`, `${replacement}:`));
        }
        const normalize = (value: string) => {
          for (const [variant, replacement] of normalizations) {
            value = value.replaceAll(`${variant}:`, `${replacement}:`);
          }
          return value;
        };
        const classes = node.attributes.filter((attr): attr is TSESTree.JSXAttribute =>
          attr.type === "JSXAttribute" && attributeName(attr) === (options.classAttribute ?? "class"));
        if (classes.length !== 1) return;
        const classAttr = classes[0];
        const base = indentation(source, classAttr);
        const formatted = formatClass(source, classAttr, options, normalize, base, read);
        let classText = read(classAttr);
        let safe = false;
        if (formatted) {
          if (formatted.reasons.length && formatted.text !== classText) {
            review(classAttr, `Class formatting requires review. ${formatted.reasons.join(" ")} No automatic class-order fix was applied.`);
          } else if (!formatted.reasons.length) {
            safe = true;
            classText = formatted.text;
            replace(classAttr, classText);
            for (const edit of formatted.edits) imports.set(edit.range[0], edit);
          }
        }
        const layout = layoutAttributes(source, node, options, { text: classText, base, formatted: safe }, read);
        if (!layout || layout.text === read(node)) return;
        if (layout.unsafe) {
          for (const issue of layout.issues) review(issue.node, issue.message);
        } else replace(node, layout.text);
      },
      "Program:exit"() {
        if (!edits.length) return;
        // One file-level edit avoids overlapping tag/import fixes being dropped by Oxlint.
        const all = [...edits, ...imports.values()].sort((a, b) => b.range[0] - a.range[0] || b.range[1] - a.range[1]);
        let text = source.text;
        for (const edit of all) text = text.slice(0, edit.range[0]) + edit.text + text.slice(edit.range[1]);
        if (text === source.text) return;
        for (const edit of edits) {
          context.report({
            loc: {
              start: source.getLocFromIndex(edit.range[0]),
              end: source.getLocFromIndex(edit.range[1]),
            },
            messageId: "normalize",
            data: { message: "Normalize JSX classes, data variants, attribute layout, arrow JSX parentheses and nested tags." },
            fix: (fixer) => fixer.replaceTextRange([0, source.text.length], text),
          });
        }
      },
    };
  },
};

/** @scope * */
export default rule;
