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
import { Assignment } from "@/core/authz/Assignment";

export const aggregates: Readonly<Record<string, AnyAggregate>> = {
  ...domain,
  access: untyped(
    Access,
    commandValidator(createValidate<SentKind<typeof Access>>(), createValidateEquals<SentCommand<typeof Access>>()),
  ),
  assignment: untyped(
    Assignment,
    commandValidator(createValidate<SentKind<typeof Assignment>>(), createValidateEquals<SentCommand<typeof Assignment>>()),
  ),
};

/**
 * Marks every state kept in storage. Raise it with each change to the shape or the meaning of a state, so that those
 * kept before are built again.
 */
export const stateVersion = 1;
