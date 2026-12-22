import { createValidate, createValidateEquals, type tags } from "typia";

import type { AnyDomainEntity, CommandFromDomainEntity } from "@/shared/core/es/DomainEntity";
import type { AnyAggregate, CheckRequest, CheckResult } from "@/shared/core/es/runtime/Aggregate";
import { StandardSchema, type StandardSchemaV1 } from "@/shared/type/struct/StandardSchema";
import { __id } from "@/shared/type/struct/Id";
import type { __brand, Unbrand, UnbrandDeep } from "@/shared/type/utility/Branded";

import { Checks } from "./Checks";
import { Document } from "./model/Document";
import { Link } from "./model/Link";
import { Referent } from "./model/Referent";
import { TextChunk } from "./editing/TextChunk";
import { Workspace } from "./space/Workspace";

/**
 * A payload as it is on the wire: brands exist only for the type checker, and Typia cannot validate a branded
 * primitive, so each brand is dropped, and an ID of the domain is a string in the form of a UUID, which its validator
 * checks.
 */
export type SentPayload<T>
  = T extends { readonly [__brand]: { readonly [__id]: unknown } } ? string & tags.Format<"uuid">
    : T extends { readonly [__brand]: unknown } ? Unbrand<T>
      : T extends readonly (infer Item)[] ? SentPayload<Item>[]
        : T extends object ? { [K in keyof T]: SentPayload<T[K]> }
          : T;

/**
 * A command sent to `Entity` as it is on the wire. Its metadata is unbranded only, as the ID of a command a process
 * sends is derived from what it reacts to, in a form no client can send.
 */
export type SentCommand<Entity extends AnyDomainEntity> = CommandFromDomainEntity<Entity> extends infer Command
  ? Command extends { payload: infer Payload }
    ? UnbrandDeep<Omit<Command, "payload">> & { payload: SentPayload<Payload> }
    : never
  : never;

/** The kind of a command sent to `Entity`, alone, so that an unknown kind is refused with a short issue. */
export type SentKind<Entity extends AnyDomainEntity> = { kind: SentCommand<Entity>["kind"] };

/**
 * Drops the command and event types of `entity`, as the bus and the replicas take any aggregate, and gives it
 * `validate`, and `check` when it has rules across aggregates. A command from the network holds whatever its sender
 * wrote, so the bus checks it with `validate` first.
 * @example
 *   untyped(TextChunk, commandValidator(createValidate<SentKind<typeof TextChunk>>(), createValidateEquals<SentCommand<typeof TextChunk>>()));
 */
export const untyped = (
  entity: AnyDomainEntity,
  validate: StandardSchemaV1,
  check?: (request: CheckRequest) => Promise<CheckResult>,
): AnyAggregate => ({ ...(entity as unknown as AnyAggregate), validate, ...(check ? { check } : {}) });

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
    Checks.document,
  ),
  referent: untyped(
    Referent,
    commandValidator(createValidate<SentKind<typeof Referent>>(), createValidateEquals<SentCommand<typeof Referent>>()),
  ),
  link: untyped(
    Link,
    commandValidator(createValidate<SentKind<typeof Link>>(), createValidateEquals<SentCommand<typeof Link>>()),
    Checks.link,
  ),
  workspace: untyped(
    Workspace,
    commandValidator(
      createValidate<SentKind<typeof Workspace>>(),
      createValidateEquals<SentCommand<typeof Workspace>>(),
    ),
  ),
};
