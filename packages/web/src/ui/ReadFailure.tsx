import { createEffect, createMemo, Show } from "solid-js";

import type { Topic } from "@/core/app/common/Topic";
import { cn } from "@/web/fn/cn";
import { createChangeCount } from "@/web/fn/createChangeCount";
import type { ClientSession } from "@/web/sync/ClientSession";

import { Button } from "./Button";
import { Icon } from "./icon";
import { discardIcon, resendIcon } from "./icon/names";
import { smallButton } from "./RejectionActions";
import { useToasts } from "./toast/Toasts";

const message = "最新の内容を読み込めません";

const ReadFailureActions = (props: { session: ClientSession; topics: () => Iterable<Topic> }) => (
  <span class="flex gap-0.5 text-xs/none"
    role="toolbar"
    aria-label="読み込みの失敗"
  >
    <Button class={cn(smallButton, "focus-visible:bg-main/15 hover:bg-main/15 text-accent")}
      data-small
      aria-label="再読み込み"
      title="再読み込み"
      onApply={() => props.session.retryReads()}
    >
      <Icon icon={resendIcon} />
    </Button>
    <Button class={cn(smallButton, "focus-visible:bg-main/15 hover:bg-main/15 text-dim hover:text-main")}
      data-small
      aria-label="閉じる"
      title="閉じる"
      onApply={() => props.session.dismissReads(props.topics())}
    >
      <Icon icon={discardIcon} />
    </Button>
  </span>
);

/** Shows nothing unless reading any of `topics` keeps failing. */
export const ReadFailureNote = (props: { session: ClientSession; topics: readonly Topic[]; class?: string }) => {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const failed = createMemo(() => (changeCount(), props.topics.some((topic) => props.session.failedReads().has(topic))));
  return (
    <Show when={failed()}>
      <span class={cn("flex flex-wrap items-center gap-2 text-xs text-accent", props.class)}
        role="alert"
        data-testid="read-failed"
      >
        {message}
        <ReadFailureActions session={props.session} topics={() => props.topics} />
      </span>
    </Show>
  );
};

/**
 * One toast for whatever of `session` keeps failing. It goes by itself once everything was read, and a retry that
 * fails, or something else that fails later, shows a new one.
 */
export const useReadFailureToast = (session: () => ClientSession, title: () => string) => {
  const toasts = useToasts();
  const changeCount = createChangeCount((listener) => session().subscribe(listener));
  const failed = createMemo(() => (changeCount(), session().failedReads().size > 0));
  createEffect(() => (failed() ? { session: session(), title: title() } : undefined), (current) => {
    if (!current) return;
    return toasts.show({
      title: current.title,
      body: () => (
        <div class="flex flex-col"
          data-testid="read-failure-toast"
        >
          <span>{message}</span>
          <span class="text-dim">自動でも再試行しています</span>
        </div>
      ),
      actions: () => <ReadFailureActions session={current.session} topics={() => current.session.failedReads()} />,
    });
  });
};
