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

/**
 * Every aggregate that the server handles and the client replicates: the domain's, the accesses, and the assignment of
 * each ID.
 */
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
 * The version of the states the aggregates' `apply` gives, which every state kept in storage is marked with. Raise it
 * with each change to the shape or the meaning of a state, so that the states kept before are built again.
 */
export const stateVersion = 1;
