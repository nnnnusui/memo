/** `files` are the paths that the commit changed. */
export type Commit = { message: string; files: readonly string[] };

export const labels = {
  feature: "✨ feature",
  design: "💄 design",
  refactor: "♻️ refactor",
  test: "🧪 test",
  devEnv: "🛠️ dev-env",
  bug: "🐛 bug",
  docs: "📝 docs",
} as const;

export type Label = (typeof labels)[keyof typeof labels];

/** By the prefixes of `.gitmessage`. One that is missing here, such as that of a merge, gives no label. */
const labelOfPrefix: Readonly<Record<string, Label>> = {
  lipstick: labels.design,
  recycle: labels.refactor,
  broom: labels.refactor,
  fire: labels.refactor,
  file_folder: labels.refactor,
  card_index_dividers: labels.refactor,
  straight_ruler: labels.refactor,
  triangular_ruler: labels.refactor,
  test_tube: labels.test,
  hammer_and_wrench: labels.devEnv,
  package: labels.devEnv,
  octocat: labels.devEnv,
  bug: labels.bug,
  memo: labels.docs,
};

const labelOf = ({ message }: Commit): Label | undefined => {
  const prefix = /^:([a-z0-9_+-]+):/.exec(message)?.[1];
  return prefix === undefined ? labels.feature : labelOfPrefix[prefix];
};

const isDocument = (file: string): boolean => file.endsWith(".md");

/**
 * Beside a feature, the other work on the files that the feature changed anyway is a part of it, and only that on
 * other files is told. Documents are told only where there is nothing else, as every feature brings some.
 * @example
 *   // A feature changed a.ts and b.ts
 *   labelsOf([feature, { message: ":lipstick: …", files: ["a.ts"] }]); // ["✨ feature"]
 *   labelsOf([feature, { message: ":lipstick: …", files: ["a.ts", "c.ts"] }]); // ["✨ feature", "💄 design"]
 */
export const labelsOf = (commits: readonly Commit[]): Label[] => {
  const labeled = commits.map((commit) => ({ label: labelOf(commit), files: commit.files }));
  const features = labeled.filter(({ label }) => label === labels.feature);
  const ofFeature = new Set(features.flatMap(({ files }) => files));
  const isApart = (files: readonly string[]) =>
    features.length === 0 || files.some((file) => !ofFeature.has(file) && !isDocument(file));
  const found = new Set<Label>(labeled.flatMap(({ label, files }) =>
    (label && label !== labels.docs && (label === labels.feature || isApart(files)) ? [label] : [])));
  if (found.size === 0 && labeled.some(({ label }) => label === labels.docs)) return [labels.docs];
  return Object.values(labels).filter((label) => found.has(label));
};
