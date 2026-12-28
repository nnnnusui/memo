import { createEffect, createMemo, Show } from "solid-js";

import type { LinkState } from "@/core/domain/model/Link";
import { createRevision } from "@/web/fn/createRevision";
import type { ClientSession, Rejection } from "@/web/sync/ClientSession";

import { describeOperation } from "../describeOperation";
import { describeRejection } from "../describeRejection";
import { Icon } from "../icon";
import { discardIcon } from "../icon/names";
import { RejectionActions } from "../RejectionActions";
import { useToasts } from "./Toasts";

/** The name a pane is shown with, as its heading gives it. */
export const clientName = (session: ClientSession): string => `Client ${session.name ?? "(anonymous)"}`;

/** What a rejection's link was, read through every layer, as a deleted or rejected link is only there. */
const linkOf = (session: ClientSession, rejection: Rejection): LinkState | undefined =>
  (rejection.target.kind === "link" ? session.read(rejection.target)?.value as LinkState | undefined : undefined);

/** The body of the toast of a rejected operation: what it tried, and why it was rejected. */
const RejectionToast = (props: { session: ClientSession; rejection: Rejection }) => (
  <div class="flex flex-col"
    data-testid="rejection-toast"
  >
    <span>「{describeOperation(props.rejection, linkOf(props.session, props.rejection))}」が却下されました</span>
    <span class="text-dim">{describeRejection(props.rejection.error)}</span>
  </div>
);

/**
 * The buttons at the top right of the toast of a rejected operation: while it is still rejected, to send it again or
 * discard it, either of which closes the toast; once it is not, as it was sent again or discarded elsewhere, the
 * discard button only closes the toast.
 */
const RejectionToastActions = (props: { session: ClientSession; rejection: Rejection; onClose: () => void }) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const rejected = createMemo(() => (revision(), props.session.statusOf(props.rejection.id).kind === "rejected"));
  return (
    <Show
      when={rejected()}
      fallback={(
        <button class="p-0.5 hover:bg-main/15 rounded text-xs/none text-dim hover:text-main"
          type="button"
          aria-label="取り消し"
          title="通知を閉じる"
          onClick={() => props.onClose()}
        >
          <Icon icon={discardIcon} />
        </button>
      )}
    >
      <RejectionActions small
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
    </Show>
  );
};

/**
 * Shows a toast for each operation of `session` the server rejects, titled `title`, or by the client without it: one per flow, for the
 * rejection that tells why, its first, so the commands of one annotation make one toast. A flow rejected again after
 * it is sent again shows a new one.
 */
export const useRejectionToasts = (session: () => ClientSession, title?: string) => {
  const toasts = useToasts();
  createEffect(session, (current) =>
    current.onRejected((rejection) => {
      if (current.rejectionOf(rejection.id)?.id !== rejection.id) return;
      let close = () => {};
      close = toasts.show({
        title: title ?? clientName(current),
        body: () => <RejectionToast session={current} rejection={rejection} />,
        actions: () => <RejectionToastActions session={current} rejection={rejection} onClose={() => close()} />,
      });
    }));
};
