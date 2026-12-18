import { createMemo, createSignal, Match, Switch } from "solid-js";

import type { LinkState } from "@/core/domain/link/Link";
import { cn } from "@/web/fn/cn";
import { createRevision } from "@/web/fn/createRevision";
import { createSteady } from "@/web/fn/steady";
import type { Step } from "@/web/notes/Annotate";
import type { ClientSession, OperationStatus } from "@/web/sync/ClientSession";

import { describeOperation } from "./describeOperation";
import { describeRejection } from "./describeRejection";
import { Icon } from "./icon";
import { refreshingIcon } from "./icon/names";
import { RejectionActions } from "./RejectionActions";

/** The last operation a group of buttons sent, and where it stands. */
export type Operation = {
  /** Sends `steps` as one flow, so its status follows it when it is sent again, and follows it from now on. */
  send: (steps: readonly Step[]) => void;
  /** Where the last operation sent stands; `undefined` before any. */
  status: () => OperationStatus | undefined;
};

/**
 * Follows the operations a group of buttons sends through `session`, such as the buttons that promote a referent. It
 * belongs to the group rather than to a button, as the button that sent an operation is often replaced as its result
 * is predicted, and comes back when it is rejected.
 */
export const useOperation = (session: ClientSession): Operation => {
  const revision = createRevision((listener) => session.subscribe(listener));
  const [id, setId] = createSignal<string>();
  const status = createMemo((): OperationStatus | undefined => {
    revision();
    const current = id();
    return current === undefined ? undefined : session.statusOf(current);
  });
  return { send: (steps) => setId(session.submitFlow(steps)), status };
};

/**
 * Where `operation` stands, beside its buttons: that it is being sent, once that takes long enough to notice, and once
 * rejected, what was rejected and why, with the buttons to send it again or discard it. Nothing once it is done.
 * `class` places it, such as on a line of its own in a header.
 */
export const OperationNote = (props: { session: ClientSession; operation: Operation; class?: string }) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const pending = createSteady(() => props.operation.status()?.kind === "pending", { delay: 300, minimum: 600 });
  const rejection = () => {
    const status = props.operation.status();
    return status?.kind === "rejected" ? status.rejection : undefined;
  };
  const link = () => {
    revision();
    const target = rejection()?.target;
    return target?.kind === "link" ? props.session.read(target)?.value as LinkState | undefined : undefined;
  };
  return (
    <Switch>
      <Match when={rejection()}>
        {(rejected) => (
          <span class={cn("inline-flex flex-wrap items-center gap-2 text-xs text-accent", props.class)}
            role="alert"
            data-testid="operation-rejected"
          >
            <span>「{describeOperation(rejected(), link())}」が却下されました</span>
            <span class="text-dim">{describeRejection(rejected().error)}</span>
            <span class="border border-main/30 rounded-lg overflow-hidden">
              <RejectionActions
                rejection={rejected()}
                label="却下された操作"
                actions={{
                  resend: (id) => props.session.resend(id),
                  discard: (id) => props.session.discard(id),
                  describe: describeRejection,
                }}
              />
            </span>
          </span>
        )}
      </Match>
      <Match when={pending()}>
        <span class={cn("inline-flex items-center gap-1 text-xs text-dim", props.class)}
          role="status"
        >
          <Icon icon={refreshingIcon} />
          送信中
        </span>
      </Match>
    </Switch>
  );
};
