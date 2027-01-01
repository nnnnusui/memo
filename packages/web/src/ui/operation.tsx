import { createMemo, createSignal, Match, Switch } from "solid-js";

import type { LinkState } from "@/core/domain/model/Link";
import { cn } from "@/web/fn/cn";
import { createSteady } from "@/web/fn/steady";
import type { Step } from "@/web/notes/Annotate";
import type { ClientSession, OperationStatus } from "@/web/sync/ClientSession";

import { describeOperation } from "./describeOperation";
import { describeRejection } from "./describeRejection";
import { Icon } from "./icon";
import { refreshingIcon } from "./icon/names";
import { RejectionActions } from "./RejectionActions";
import { useFlows } from "./undo/UndoContext";

/** The last operation that a group of buttons sent. */
export type Operation = {
  /** As one flow, so that the status follows the operation when it is sent again. */
  send: (steps: readonly Step[]) => void;
  /** As `send`, but the flow is only held. Returns its ID. */
  hold: (steps: readonly Step[]) => string;
  /** Of a held flow. */
  drop: (flow: string) => void;
  /** `undefined` before any operation. */
  status: () => OperationStatus | undefined;
};

/**
 * Belongs to the group of buttons rather than to a button, as the one that sent an operation is often replaced as its
 * result is predicted, and comes back when it is rejected.
 */
export const useOperation = (session: ClientSession): Operation => {
  const flows = useFlows(session);
  const [id, setId] = createSignal<string>();
  const status = createMemo((): OperationStatus | undefined => {
    const current = id();
    return current === undefined ? undefined : session.statusOf(current);
  });
  return {
    send: (steps) => setId(flows.submitFlow(steps)),
    hold: (steps) => {
      const flow = flows.hold(steps);
      setId(flow);
      return flow;
    },
    drop: (flow) => flows.drop(flow),
    status,
  };
};

/** Tells that the operation is being sent only once that takes long enough to notice. Shows nothing once it is done. */
export const OperationNote = (props: { session: ClientSession; operation: Operation; class?: string }) => {
  const pending = createSteady(() => props.operation.status()?.kind === "pending", { delay: 300, minimum: 600 });
  const rejection = () => {
    const status = props.operation.status();
    return status?.kind === "rejected" ? status.rejection : undefined;
  };
  const link = () => {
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
            <span>
              <RejectionActions small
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
