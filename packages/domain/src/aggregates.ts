import type { AnyDomainEntity } from "@/shared/core/es/DomainEntity";
import { Access } from "./access/Access";
import { Document } from "./document/Document";
import { Referent } from "./referent/Referent";
import { Link } from "./link/Link";
import { Section } from "./section/Section";
import { Workspace } from "./workspace/Workspace";

import type { AnyAggregate } from "@/shared/core/es/runtime/Aggregate";

/**
 * Drops the command and event types of `entity`. The bus receives commands from the network, where these types do
 * not hold anyway; payloads are not validated at run time yet.
 */
const untyped = (entity: AnyDomainEntity): AnyAggregate => entity as unknown as AnyAggregate;

/** Every aggregate of the domain, by the kind that names its streams. */
export const aggregates: Readonly<Record<string, AnyAggregate>> = {
  section: untyped(Section),
  document: untyped(Document),
  referent: untyped(Referent),
  link: untyped(Link),
  workspace: untyped(Workspace),
  access: untyped(Access),
};
