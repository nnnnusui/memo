import { createEffect, createMemo, Show } from "solid-js";

import type { LinkState } from "@/core/domain/model/Link";
import { createChangeCount } from "@/web/fn/createChangeCount";
import type { ClientSession, Rejection } from "@/web/sync/ClientSession";

import { describeOperation } from "../describeOperation";
import { describeRejection } from "../describeRejection";
import { Icon } from "../icon";
import { discardIcon } from "../icon/names";
import { RejectionActions } from "../RejectionActions";
import { useToasts } from "./Toasts";

export const clientName = (session: ClientSession): string => `Client ${session.name ?? "(anonymous)"}`;

/** Read through every layer, as a deleted or rejected link is only there. */
const linkOf = (session: ClientSession, rejection: Rejection): LinkState | undefined =>
  (rejection.target.kind === "link" ? session.read(rejection.target)?.value as LinkState | undefined : undefined);

const RejectionToast = (props: { session: ClientSession; rejection: Rejection }) => (
  <div class="flex flex-col"
    data-testid="rejection-toast"
  >
    <span>「{describeOperation(props.rejection, linkOf(props.session, props.rejection))}」が却下されました</span>
    <span class="text-dim">{describeRejection(props.rejection.error)}</span>
  </div>
);

/**
 * An operation that is no longer rejected, as it was sent again or discarded elsewhere, leaves only a button that
 * closes the toast.
 */
const RejectionToastActions = (props: { session: ClientSession; rejection: Rejection; onClose: () => void }) => {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const rejected = createMemo(() => (changeCount(), props.session.statusOf(props.rejection.id).kind === "rejected"));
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
 * One toast per flow, for the rejection that tells why. A flow rejected again after it is sent again shows a new one.
 * Without `title`, the toast is titled by the client.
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
