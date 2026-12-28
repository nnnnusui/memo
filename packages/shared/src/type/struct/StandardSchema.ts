/**
 * The Standard Schema (v1, https://standardschema.dev), so that code that validates depends on no library.
 * @scope *
 */
export type StandardSchemaV1<Input = unknown, Output = Input> = {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => StandardResult<Output> | Promise<StandardResult<Output>>;
    readonly types?: { readonly input: Input; readonly output: Output } | undefined;
  };
};

export type StandardResult<Output>
  = | { readonly value: Output; readonly issues?: undefined }
    | { readonly issues: readonly StandardIssue[] };

export type StandardIssue = {
  readonly message: string;
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined;
};

const keyOf = (segment: PropertyKey | { readonly key: PropertyKey }) =>
  String(typeof segment === "object" ? segment.key : segment);

/**
 * @example
 *   StandardSchema.describe({ message: "expected string", path: ["payload", "piece", "text"] });
 *   // "payload.piece.text: expected string"
 */
const describe = (issue: StandardIssue): string =>
  issue.path?.length ? `${issue.path.map(keyOf).join(".")}: ${issue.message}` : issue.message;

const issuesOf = async (schema: StandardSchemaV1, value: unknown): Promise<string[]> => {
  const result = await schema["~standard"].validate(value);
  return result.issues ? result.issues.map(describe) : [];
};

/** Refuses with the issues of the first schema that refuses, so that a check whose issue reads better can go first. */
const first = (...schemas: readonly StandardSchemaV1[]): StandardSchemaV1 => ({
  "~standard": {
    version: 1,
    vendor: "first",
    validate: async (value) => {
      for (const schema of schemas) {
        const result = await schema["~standard"].validate(value);
        if (result.issues) return result;
      }
      return { value };
    },
  },
});

/** @scope * */
export const StandardSchema = { describe, issuesOf, first };
