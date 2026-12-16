import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";

import { aggregates as domain, untyped } from "@/core/domain/aggregates";
import { Access } from "@/core/authz/Access";

/** Every aggregate that the server handles and the client replicates: the domain's, and the access of each scope. */
export const aggregates: Readonly<Record<string, AnyAggregate>> = { ...domain, access: untyped(Access) };
