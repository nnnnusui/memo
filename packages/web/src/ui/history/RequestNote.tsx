import { Match, Switch } from "solid-js";

import { cn } from "@/web/fn/cn";

export const historyButtonClass = "self-start px-2 py-0.5 border border-dim/40 rounded text-xs text-dim hover:text-main";

export type RequestStatus = "loading" | "failed" | "unreadable" | "read";

/** Shows nothing once it was read. `what` is what is asked for, such as 履歴. */
export const RequestNote = (props: { status: RequestStatus; what: string; onRetry: () => void; class?: string }) => (
  <Switch>
    <Match when={props.status === "loading"}>
      <p class={cn("text-sm text-dim", props.class)}>{props.what}を読み込んでいます</p>
    </Match>
    <Match when={props.status === "unreadable"}>
      <p class={cn("text-sm text-dim", props.class)}>{props.what}は表示できません</p>
    </Match>
    <Match when={props.status === "failed"}>
      <p class={cn("flex flex-wrap items-center gap-2 text-sm text-accent", props.class)}
        role="alert"
      >
        {props.what}を読み込めません
        <button class={historyButtonClass}
          type="button"
          onClick={() => props.onRetry()}
        >
          再読み込み
        </button>
      </p>
    </Match>
  </Switch>
);
