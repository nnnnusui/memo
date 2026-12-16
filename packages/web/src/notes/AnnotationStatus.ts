import type { LinkState } from "@/core/domain/link/Link";
import type { AnyCommand, Target } from "@/shared/core/es/runtime/Command";
import type { RejectedEdit } from "@/web/text/EditStatus";

/** The status of the client's own annotation: its link sent and not yet accepted, or rejected as `rejection`. */
export type MarkStatus = { kind: "pending" } | { kind: "rejected"; rejection: RejectedEdit };

type Sent = { target: Target; command: AnyCommand };

/** The link a `link.create` command from text in `section` creates, or `undefined` for any other command. */
const createdIn = (section: string, { target, command }: Sent): LinkState | undefined => {
  if (target.kind !== "link" || command.kind !== "create") return undefined;
  const payload = command.payload as Omit<LinkState, "deleted">;
  if (payload.source?.kind !== "text" || payload.source.section !== section) return undefined;
  return { ...payload, deleted: false };
};

/**
 * The client's own annotations of `section` that the server has not accepted: the IDs of the links from its text whose
 * creation is pending, which the server does not list on the section yet, and the links whose creation was rejected,
 * as their commands would have created them. A rejected link is given the first rejection of its flow, the one that
 * tells why, such as the creation of the referent it links to.
 * @example
 *   const { pending, rejected } = AnnotationStatus.ofSection(section, session.pendingCommands(), session.rejections());
 */
const ofSection = (
  section: string,
  pending: readonly Sent[],
  rejections: readonly (Sent & RejectedEdit & { flow?: string | undefined })[],
): { pending: ReadonlySet<string>; rejected: readonly { link: LinkState; rejection: RejectedEdit }[] } => ({
  pending: new Set(pending.flatMap((sent) => createdIn(section, sent)?.id ?? [])),
  rejected: rejections.flatMap((rejection) => {
    const link = createdIn(section, rejection);
    if (!link) return [];
    const first = rejection.flow === undefined ? rejection : rejections.find((it) => it.flow === rejection.flow);
    return [{ link, rejection: first ?? rejection }];
  }),
});

/** The status of the client's own annotations, to show on their marks. */
export const AnnotationStatus = { ofSection };
