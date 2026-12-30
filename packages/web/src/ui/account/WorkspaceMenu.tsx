import { createMemo, createSignal, For } from "solid-js";

import type { WorkspaceId } from "@/core/domain/id";
import type { WorkspaceState } from "@/core/domain/space/Workspace";
import { createChangeCount } from "@/web/fn/createChangeCount";
import type { ClientSession } from "@/web/sync/ClientSession";

import { useAggregates } from "../subscription";
import { HeaderMenu } from "./HeaderMenu";
import { cn } from "@/web/fn/cn";
import { IconButton } from "../IconButton";
import { iconButtonClass } from "../iconButtonClass";
import { addIcon } from "../icon/names";

/** The button names the workspace shown. */
export function WorkspaceMenu(props: {
  session: ClientSession;
  workspaces: readonly WorkspaceId[];
  current: WorkspaceId;
  onOpen: (workspace: WorkspaceId) => void;
  onCreate: (name: string) => void;
}) {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  useAggregates(() => props.workspaces.map((id) => ({ kind: "workspace", id })));
  const names = createMemo(() => {
    changeCount();
    return new Map(props.workspaces.map((id) => [id, (props.session.view({ kind: "workspace", id }) as WorkspaceState | undefined)?.name ?? "…"]));
  });
  const [name, setName] = createSignal("");
  return (
    <HeaderMenu label="ワークスペース" button={names().get(props.current) ?? "…"}>
      {(close) => (
        <div class="flex flex-col gap-3 text-sm">
          <ul class="flex flex-col">
            <For each={props.workspaces}>
              {(workspace) => (
                <li>
                  <button
                    class={cn(
                      "w-full",
                      "px-2 py-1 aria-[current]:bg-link/20 hover:bg-link/10 rounded",
                      "text-left aria-[current]:text-link",
                    )}
                    type="button"
                    aria-current={workspace === props.current ? "true" : undefined}
                    onClick={() => {
                      close();
                      props.onOpen(workspace);
                    }}
                  >{names().get(workspace)}</button>
                </li>
              )}
            </For>
          </ul>
          <form class="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (name().trim() === "") return;
              close();
              props.onCreate(name().trim());
              setName("");
            }}
          >
            <input class="w-40 px-2 py-0.5 bg-base border border-dim/40 rounded"
              aria-label="新しいワークスペースの名前"
              placeholder="新しいワークスペース"
              value={name()}
              onInput={(event) => setName(event.currentTarget.value)}
            />
            <IconButton class={iconButtonClass}
              as="button"
              type="submit"
              icon={addIcon}
              label="作成"
            />
          </form>
        </div>
      )}
    </HeaderMenu>
  );
}
