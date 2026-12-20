import { createValidate, createValidateEquals } from "typia";

import type { AnyDomainEntity, CommandFromDomainEntity } from "@/shared/core/es/DomainEntity";
import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";
import { StandardSchema, type StandardSchemaV1 } from "@/shared/type/struct/StandardSchema";
import type { UnbrandDeep } from "@/shared/type/utility/Branded";

import { Document } from "./document/Document";
import { Link } from "./link/Link";
import { Referent } from "./referent/Referent";
import { TextChunk } from "./textChunk/TextChunk";
import { Workspace } from "./workspace/Workspace";

/**
 * A command sent to `Entity` as it is on the wire: brands exist only for the type checker, and Typia cannot validate
 * a branded primitive.
 */
export type SentCommand<Entity extends AnyDomainEntity> = UnbrandDeep<CommandFromDomainEntity<Entity>>;

/** The kind of a command sent to `Entity`, alone, so that an unknown kind is refused with a short issue. */
export type SentKind<Entity extends AnyDomainEntity> = { kind: SentCommand<Entity>["kind"] };

/**
 * Drops the command and event types of `entity`, as the bus and the replicas take any aggregate, and gives it
 * `validate`. A command from the network holds whatever its sender wrote, so the bus checks it with `validate`
 * first.
 * @example
 *   untyped(TextChunk, commandValidator(createValidate<SentKind<typeof TextChunk>>(), createValidateEquals<SentCommand<typeof TextChunk>>()));
 */
export const untyped = (entity: AnyDomainEntity, validate: StandardSchemaV1): AnyAggregate =>
  ({ ...(entity as unknown as AnyAggregate), validate });

/**
 * The validator of the commands of an aggregate: the kind first, then the whole command, which may hold no property
 * its type does not name, as its payload is stored in its events as it is. Typia writes both validators at the call
 * site, so each aggregate calls `createValidate` and `createValidateEquals` on its own types.
 */
export const commandValidator = (kind: StandardSchemaV1, whole: StandardSchemaV1): StandardSchemaV1 =>
  StandardSchema.first(kind, whole);

/** Every aggregate of the domain, by the kind that names its streams. Access is not one: see `@/core/app/common/aggregates`. */
export const aggregates: Readonly<Record<string, AnyAggregate>> = {
  textChunk: untyped(
    TextChunk,
    commandValidator(createValidate<SentKind<typeof TextChunk>>(), createValidateEquals<SentCommand<typeof TextChunk>>()),
  ),
  document: untyped(
    Document,
    commandValidator(createValidate<SentKind<typeof Document>>(), createValidateEquals<SentCommand<typeof Document>>()),
  ),
  referent: untyped(
    Referent,
    commandValidator(createValidate<SentKind<typeof Referent>>(), createValidateEquals<SentCommand<typeof Referent>>()),
  ),
  link: untyped(
    Link,
    commandValidator(createValidate<SentKind<typeof Link>>(), createValidateEquals<SentCommand<typeof Link>>()),
  ),
  workspace: untyped(
    Workspace,
    commandValidator(
      createValidate<SentKind<typeof Workspace>>(),
      createValidateEquals<SentCommand<typeof Workspace>>(),
    ),
  ),
};
