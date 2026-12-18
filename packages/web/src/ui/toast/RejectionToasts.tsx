import { createEffect, createMemo, Show } from "solid-js";

import type { LinkState } from "@/core/domain/link/Link";
import { createRevision } from "@/web/fn/createRevision";
import type { ClientSession, Rejection } from "@/web/sync/ClientSession";

import { describeOperation } from "../describeOperation";
import { describeRejection } from "../describeRejection";
import { RejectionActions } from "../RejectionActions";
import { useToasts } from "./Toasts";

/** The name a pane is shown with, as its heading gives it. */
export const clientName = (session: ClientSession): string => `Client ${session.name ?? "(anonymous)"}`;

/** What a rejection's link was, read through every layer, as a deleted or rejected link is only there. */
const linkOf = (session: ClientSession, rejection: Rejection): LinkState | undefined =>
  (rejection.target.kind === "link" ? session.read(rejection.target)?.value as LinkState | undefined : undefined);

/**
 * The body of the toast of a rejected operation: what it tried, why it was rejected, and while it still is, the buttons
 * to send it again or discard it, which close the toast.
 */
const RejectionToast = (props: { session: ClientSession; rejection: Rejection; onClose: () => void }) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const rejected = createMemo(() => (revision(), props.session.statusOf(props.rejection.id).kind === "rejected"));
  return (
    <div class="flex items-center gap-2"
      data-testid="rejection-toast"
    >
      <div class="flex flex-col">
        <span>「{describeOperation(props.rejection, linkOf(props.session, props.rejection))}」が却下されました</span>
        <span class="text-dim">{describeRejection(props.rejection.error)}</span>
      </div>
      <Show when={rejected()}>
        <span class="ml-auto border border-main/30 rounded-lg overflow-hidden">
          <RejectionActions class="text-xs/none"
            rejection={props.rejection}
            label="却下された操作"
            actions={{
              resend: (id) => {
                props.session.resend(id);
                props.onClose();
              },
              discard: (id) => {
                props.session.discard(id);
                props.onClose();
              },
              describe: describeRejection,
            }}
          />
        </span>
      </Show>
    </div>
  );
};

/**
 * Shows a toast for each operation of `session` the server rejects, naming the client: one per flow, for the
 * rejection that tells why, its first, so the commands of one annotation make one toast. A flow rejected again after
 * it is sent again shows a new one.
 */
export const useRejectionToasts = (session: () => ClientSession) => {
  const toasts = useToasts();
  createEffect(session, (current) =>
    current.onRejected((rejection) => {
      if (current.rejectionOf(rejection.id)?.id !== rejection.id) return;
      let close = () => {};
      close = toasts.show({
        title: clientName(current),
        body: () => <RejectionToast session={current} rejection={rejection} onClose={() => close()} />,
      });
    }));
};
