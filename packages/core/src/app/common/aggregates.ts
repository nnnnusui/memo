import { createValidate, createValidateEquals } from "typia";

import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";

import {
  aggregates as domain,
  commandValidator,
  untyped,
  type SentCommand,
  type SentKind,
} from "@/core/domain/aggregates";
import { Access } from "@/core/authz/Access";

/** Every aggregate that the server handles and the client replicates: the domain's, and the access of each scope. */
export const aggregates: Readonly<Record<string, AnyAggregate>> = {
  ...domain,
  access: untyped(
    Access,
    commandValidator(createValidate<SentKind<typeof Access>>(), createValidateEquals<SentCommand<typeof Access>>()),
  ),
};
