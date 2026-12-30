import { createMemo, createSignal, For, Show } from "solid-js";

import { Role } from "@/core/authz/Role";
import { groups as allGroups, type Group } from "@/shared/core/authz/Access";
import { Details, type TextChunkId, type WorkspaceId } from "@/core/domain/id";
import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import type { WorkspaceState } from "@/core/domain/space/Workspace";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Grants } from "@/web/notes/Grants";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { useAggregates } from "./subscription";
import { IconButton } from "./IconButton";
import { Button } from "@/web/ui/Button";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { closeIcon, grantIcon, revokeIcon } from "./icon/names";

const button = "whitespace-nowrap rounded border border-link/60 px-2 py-0.5 text-sm text-link hover:bg-link/10 disabled:opacity-40";
const select = "rounded border border-dim/40 bg-base px-1 disabled:opacity-60";

const groupLabels: Readonly<Record<Group, string>> = { everyone: "全員（未ログインも）", signedIn: "ログイン済みユーザー" };

const groupRoles = Role.all.filter((role) => role !== "owner");

/**
 * To be called after a change was submitted, which the session predicts at once: a command that is refused, such as for
 * the last owner, would otherwise leave the refused choice showing.
 */
const showHeld = (select: HTMLSelectElement, role: string | undefined) => {
  select.value = role ?? "";
};

/** `workspace` is the one that a referent may share its access with. */
type Assigned = { id: string; label: string; workspace?: string };

/** Without `chunk`, the panel shows the access of the workspace alone. */
export function AccessPanel(props: {
  session: ClientSession;
  workspace: WorkspaceId;
  chunk?: TextChunkId;
  onClose: () => void;
}) {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const me = props.session.name;

  const document = createMemo(() => {
    changeCount();
    if (props.chunk === undefined) return undefined;
    return (props.session.view({ kind: "textChunk", id: props.chunk }) as TextChunkState | undefined)?.document;
  });
  const assigned = createMemo((): Assigned[] => {
    changeCount();
    const workspaceName = (props.session.view({ kind: "workspace", id: props.workspace }) as WorkspaceState | undefined)?.name;
    const list: Assigned[] = [{ id: props.workspace, label: `ワークスペース「${workspaceName ?? "…"}」` }];
    const id = document();
    const referent = id && Details.referentOf(id);
    if (referent) {
      const name = Referents.nameOfId(props.session, referent);
      list.push({ id: referent, label: `ドキュメント「${name ?? "…"}」`, workspace: props.workspace });
    }
    return list;
  });
  // The names of the IDs, and the access each names.
  useAggregates((): (Target | undefined)[] => {
    changeCount();
    const id = document();
    const referent = id && Details.referentOf(id);
    return [
      { kind: "workspace", id: props.workspace },
      referent ? { kind: "referent", id: referent } : undefined,
      ...assigned().flatMap((it) => Grants.targetsOf(props.session, it.id)),
    ];
  });

  return (
    <section class="p-3 bg-base border border-link/40 rounded flex flex-col gap-3"
      aria-label="権限設定"
    >
      <header class="flex items-center gap-2">
        <h3 class="font-bold text-sm">権限設定</h3>
        <IconButton class="ml-auto"
          as={[StyleIconButton, Button]}
          icon={closeIcon}
          label="閉じる"
          onApply={() => props.onClose()}
        />
      </header>
      {/* Keyed by ID, since the list is built anew on each change: a half-filled grant must survive it. */}
      <For each={assigned()} keyed={(it) => it.id}>
        {(it) => <AssignedAccess session={props.session} assigned={it()} me={me} changeCount={changeCount} />}
      </For>
    </section>
  );
}

function AssignedAccess(props: { session: ClientSession; assigned: Assigned; me: string | undefined; changeCount: () => number }) {
  const [user, setUser] = createSignal("");
  const [role, setRole] = createSignal<Role>("viewer");
  const access = createMemo(() => (props.changeCount(), Grants.accessIdOf(props.session, props.assigned.id)));
  /** Whether the ID is decided by the access of its workspace, whose roles the panel already shows. */
  const shared = createMemo(() => {
    props.changeCount();
    const { workspace } = props.assigned;
    return workspace !== undefined && access() !== undefined && access() === Grants.accessIdOf(props.session, workspace);
  });

  const grants = createMemo(() => (props.changeCount(), shared() ? undefined : Grants.on(props.session, props.assigned.id)));
  const owner = createMemo(() => (props.changeCount(), Grants.roleOf(props.session, props.assigned.id, props.me) === "owner"));
  const users = createMemo(() => (props.changeCount(), Grants.users(props.session, props.assigned.id)));

  const submit = (kind: string, payload: unknown) => {
    const id = access();
    if (id) props.session.submit({ kind: "access", id }, kind, payload);
  };
  const grant = (name: string, next: Role) => submit("grant", { user: name, role: next });
  const grantGroup = (group: Group, next: string) =>
    (next === "" ? submit("revokeGroup", { group }) : submit("grantGroup", { group, role: next }));
  const add = () => {
    const name = user().trim();
    if (name === "") return;
    grant(name, role());
    setUser("");
  };

  return (
    <section class="flex flex-col gap-2"
      aria-label={`${props.assigned.label} の権限`}
    >
      <h4 class="font-bold text-xs text-dim">{props.assigned.label}</h4>
      <Show
        when={grants()}
        fallback={shared() && (
          <div class="flex flex-wrap items-center gap-2 text-sm text-dim">
            ワークスペースと同じ権限を使っています
            <Show when={owner()}>
              <button class={button}
                type="button"
                onClick={() => props.me && props.session.submitFlow(Grants.separate(props.session, props.assigned.id, props.me))}
              >
                ここで個別に設定する
              </button>
            </Show>
          </div>
        )}
      >
        {(current) => (
          <>
            <table class="w-fit text-sm">
              <thead class="text-xs text-dim">
                <tr>
                  <th class="pr-3 text-left font-normal">対象</th>
                  <th class="pr-3 text-left font-normal">権限</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <For each={allGroups}>
                  {(group) => (
                    <tr>
                      <td class="pr-3 whitespace-nowrap">{groupLabels[group]}</td>
                      <td class="pr-3">
                        <select class={select}
                          aria-label={`role of ${group}`}
                          disabled={!owner()}
                          onChange={(event) => {
                            grantGroup(group, event.currentTarget.value);
                            showHeld(event.currentTarget, Grants.on(props.session, props.assigned.id)?.groups[group]);
                          }}
                        >
                          <option value="" selected={current().groups[group] === undefined}>—</option>
                          <For each={groupRoles}>
                            {(option) => <option value={option} selected={option === current().groups[group]}>{option}</option>}
                          </For>
                        </select>
                      </td>
                      <td />
                    </tr>
                  )}
                </For>
                <For each={users()}>
                  {(name) => (
                    <tr>
                      <td class="pr-3 whitespace-nowrap">{name}{name === props.me ? "（自分）" : ""}</td>
                      <td class="pr-3">
                        <select class={select}
                          aria-label={`role of ${name}`}
                          disabled={!owner()}
                          onChange={(event) => {
                            grant(name, event.currentTarget.value as Role);
                            showHeld(event.currentTarget, Grants.on(props.session, props.assigned.id)?.grants[name]);
                          }}
                        >
                          <Show when={current().grants[name] === undefined}>
                            <option value="" selected>—</option>
                          </Show>
                          <For each={Role.all}>
                            {(option) => <option value={option} selected={option === current().grants[name]}>{option}</option>}
                          </For>
                        </select>
                      </td>
                      <td>
                        <Show when={owner() && current().grants[name] !== undefined}>
                          <IconButton as={[StyleIconButton, Button]}
                            icon={revokeIcon}
                            label={`revoke ${name}`}
                            title="権限を外す"
                            onApply={() => submit("revoke", { user: name })}
                          />
                        </Show>
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
            <Show when={owner()}>
              <form class="flex flex-wrap items-center gap-2 text-sm"
                onSubmit={(event) => {
                  event.preventDefault();
                  add();
                }}
              >
                <input class="w-24 px-1 bg-base border border-dim/40 rounded"
                  aria-label="付与するユーザー"
                  placeholder="ユーザー ID"
                  value={user()}
                  onInput={(event) => setUser(event.currentTarget.value)}
                />
                <select class={select}
                  aria-label="付与する権限"
                  onChange={(event) => setRole(event.currentTarget.value as Role)}
                >
                  <For each={Role.all}>{(option) => <option value={option} selected={option === role()}>{option}</option>}</For>
                </select>
                <IconButton as={[StyleIconButton, "button"]}
                  type="submit"
                  icon={grantIcon}
                  label="付与"
                />
              </form>
            </Show>
          </>
        )}
      </Show>
    </section>
  );
}
