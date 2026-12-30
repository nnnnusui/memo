import { Match, Switch } from "solid-js";

import { cn } from "@/web/fn/cn";
import type { RequestStatus } from "@/web/sync/HistoryFeed";
import { IconButton } from "../IconButton";
import { Button } from "@/web/ui/Button";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { resendIcon } from "../icon/names";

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
        <IconButton as={[StyleIconButton, Button]}
          icon={resendIcon}
          label="再読み込み"
          onApply={() => props.onRetry()}
        />
      </p>
    </Match>
  </Switch>
);
