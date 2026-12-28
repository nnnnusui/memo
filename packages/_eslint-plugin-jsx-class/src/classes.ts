import { twMerge } from "tailwind-merge";

import { defaultGroups } from "./groups.js";

export interface GroupDefinition {
  name: string;
  patterns: string[];
}

export interface CompiledGroup {
  name: string;
  patterns: RegExp[];
}

export type UnknownClassBehavior = "preserve" | "last" | "alphabetical";

interface RankedToken {
  token: string;
  index: number;
  group: number;
  order: number;
}

/** Split only at top level, preserving arbitrary values, quoted strings and escaped delimiters. */
const split = (text: string, delimiter: RegExp): string[] | undefined => {
  const parts = [];
  const stack = [];
  let quote = "";
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "\\") {
      i++;
      continue;
    }
    if (quote) {
      if (char === quote) quote = "";
      continue;
    }
    if (char === "'" || char === "\"") {
      quote = char;
      continue;
    }
    if ("[({".includes(char)) stack.push(char);
    else if ("])}".includes(char)) {
      if (stack.pop() !== { "]": "[", ")": "(", "}": "{" }[char]) return undefined;
    } else if (stack.length === 0 && delimiter.test(char)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (stack.length || quote) return undefined;
  parts.push(text.slice(start));
  return parts.filter(Boolean);
};

/** @scope * */
export const classTokens = (text: string): string[] | undefined => split(text, /\s/u);

/** @scope * */
export const utilityParts = (token: string): { variants: string[]; base: string } | undefined => {
  const parts = split(token, /:/u);
  if (!parts) return undefined;
  return {
    variants: parts.slice(0, -1),
    base: parts.at(-1)?.replace(/^!/u, "")
      .replace(/^-/u, "")
      .replace(/!$/u, "") ?? "",
  };
};

/** @scope * */
export const compileGroups = (groups: readonly GroupDefinition[] = defaultGroups): CompiledGroup[] => groups.map((group) => ({
  name: group.name,
  patterns: group.patterns.map((pattern) => new RegExp(pattern, "u")),
}));

/** @scope * */
export const classify = (token: string, groups: readonly CompiledGroup[]): { group: number; order: number } => {
  const base = utilityParts(token)?.base ?? token;
  for (let group = 0; group < groups.length; group++) {
    const order = groups[group].patterns.findIndex((pattern) => pattern.test(base));
    if (order !== -1) return { group, order };
  }
  return { group: groups.length, order: 0 };
};

const compareText = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;

/** @scope * */
export const sortTokens = (
  tokens: readonly string[],
  groups: readonly CompiledGroup[],
  unknownClasses: UnknownClassBehavior = "preserve",
): string[] => {
  const rank = (token: string) => classify(token, groups);
  const sorted = tokens.map((token, index) => ({ token, index, ...rank(token) }));
  // Unknown classes are barriers by default: never move framework/custom classes across utilities.
  const sortRun = (run: RankedToken[]): RankedToken[] => run.sort((a, b) => {
    const category = a.group - b.group || a.order - b.order;
    if (category) return category;
    if (a.group === groups.length && unknownClasses === "alphabetical") return compareText(a.token, b.token);
    const variants = (token: string) => utilityParts(token)?.variants.join(":") ?? "";
    return compareText(variants(a.token), variants(b.token)) || a.index - b.index;
  });
  if (unknownClasses !== "preserve") return sortRun(sorted).map((item) => item.token);
  const result = [];
  let run = [];
  for (const item of sorted) {
    if (item.group === groups.length) {
      result.push(...sortRun(run), item);
      run = [];
    } else run.push(item);
  }
  result.push(...sortRun(run));
  return result.map((item) => item.token);
};

/** Group contiguous sorted classes without crossing unknown-class barriers. @scope * */
export const groupedLines = (tokens: readonly string[], groups: readonly CompiledGroup[], maxLength: number): string[] => {
  const lines = [];
  let line = "";
  let previous = -1;
  for (const token of tokens) {
    const { group } = classify(token, groups);
    if (line && (group !== previous || line.length + token.length + 1 > maxLength)) {
      lines.push(line);
      line = "";
    }
    line = line ? `${line} ${token}` : token;
    previous = group;
  }
  if (line) lines.push(line);
  return lines;
};

/** Explain changes to the utilities surviving Tailwind merging. @scope * */
export const mergeRiskReason = (before: readonly string[], after: readonly string[], introducesHelper: boolean): string | undefined => {
  const original = before.join(" ");
  const mergedBefore = classTokens(twMerge(original)) ?? [];
  const mergedAfter = classTokens(twMerge(after.join(" "))) ?? [];
  if (introducesHelper && twMerge(original) !== original) {
    const removed = before.filter((token) => !mergedBefore.includes(token));
    return `Introducing the class helper would remove utilities: ${removed.map((token) => JSON.stringify(token)).join(", ")}.`;
  }
  const removed = mergedBefore.filter((token) => !mergedAfter.includes(token));
  const restored = mergedAfter.filter((token) => !mergedBefore.includes(token));
  if (!removed.length && !restored.length) return undefined;
  return `Sorting changes Tailwind merge precedence: ${[
    removed.length ? `removed ${removed.map((token) => JSON.stringify(token)).join(", ")}` : "",
    restored.length ? `restored ${restored.map((token) => JSON.stringify(token)).join(", ")}` : "",
  ].filter(Boolean).join("; ")}. Proposed order: ${JSON.stringify(after.join(" "))}.`;
};
