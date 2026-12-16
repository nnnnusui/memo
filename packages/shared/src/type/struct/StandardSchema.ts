/**
 * A validator by the Standard Schema (v1, https://standardschema.dev), which validation libraries implement, such as
 * Typia's `createValidate`. Code that validates takes one of these, so it depends on no library. The types are
 * copied from the spec, as it intends.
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

/** The result of a validation: the value, or the issues that refuse it. */
export type StandardResult<Output>
  = | { readonly value: Output; readonly issues?: undefined }
    | { readonly issues: readonly StandardIssue[] };

/** Why a value was refused: what, and where in the value. */
export type StandardIssue = {
  readonly message: string;
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined;
};

const keyOf = (segment: PropertyKey | { readonly key: PropertyKey }) =>
  String(typeof segment === "object" ? segment.key : segment);

/**
 * An issue as one line: where in the value, then what.
 * @example
 *   StandardSchema.describe({ message: "expected string", path: ["payload", "piece", "text"] });
 *   // "payload.piece.text: expected string"
 */
const describe = (issue: StandardIssue): string =>
  issue.path?.length ? `${issue.path.map(keyOf).join(".")}: ${issue.message}` : issue.message;

/** Validates `value` with `schema`: the issues as lines, or `[]` when it is valid. */
const issuesOf = async (schema: StandardSchemaV1, value: unknown): Promise<string[]> => {
  const result = await schema["~standard"].validate(value);
  return result.issues ? result.issues.map(describe) : [];
};

/**
 * A validator that runs `schemas` in order and refuses with the issues of the first that refuses, so that a check
 * whose issue reads better, such as of a command's kind, can go before the whole value's.
 * @example
 *   const command = StandardSchema.first(createValidate<Command["kind"]>(), createValidateEquals<Command>());
 */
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
