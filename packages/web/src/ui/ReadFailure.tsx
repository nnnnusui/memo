import { createEffect, createMemo, Show } from "solid-js";

import type { Topic } from "@/core/app/common/Topic";
import { cn } from "@/web/fn/cn";
import { createRevision } from "@/web/fn/createRevision";
import type { ClientSession } from "@/web/sync/ClientSession";

import { Button } from "./Button";
import { Icon } from "./icon";
import { discardIcon, resendIcon } from "./icon/names";
import { smallButton } from "./RejectionActions";
import { useToasts } from "./toast/Toasts";

const message = "最新の内容を読み込めません";

/**
 * The buttons of a failed read, as `RejectionActions` are those of a rejected edit: read again, which needs no right to
 * write, and stop telling of it, as with `topics`.
 */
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

/**
 * In the place of what is read from `topics`: that reading any of them keeps failing, with the buttons to read again or
 * to dismiss this. Nothing otherwise.
 */
export const ReadFailureNote = (props: { session: ClientSession; topics: readonly Topic[]; class?: string }) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const failed = createMemo(() => (revision(), props.topics.some((topic) => props.session.failedReads().has(topic))));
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
 * Shows one toast, titled `title`, while reading anything of `session` keeps failing, wherever on the page it shows. It
 * goes by itself once everything was read. A retry that fails, or something else that fails later, shows a new one.
 */
export const useReadFailureToast = (session: () => ClientSession, title: () => string) => {
  const toasts = useToasts();
  const revision = createRevision((listener) => session().subscribe(listener));
  const failed = createMemo(() => (revision(), session().failedReads().size > 0));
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
