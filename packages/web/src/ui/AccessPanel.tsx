import { createMemo, createSignal, For, Show } from "solid-js";

import { Role } from "@/core/authz/Role";
import { groups as allGroups, type Group } from "@/shared/core/authz/Access";
import type { DocumentState } from "@/core/domain/document/Document";
import type { TextChunkId, WorkspaceId } from "@/core/domain/id";
import type { TextChunkState } from "@/core/domain/textChunk/TextChunk";
import type { WorkspaceState } from "@/core/domain/workspace/Workspace";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createRevision } from "@/web/fn/createRevision";
import { Grants } from "@/web/notes/Grants";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { useAggregates } from "./subscription";

const button = "whitespace-nowrap rounded border border-link/60 px-2 py-0.5 text-sm text-link hover:bg-link/10 disabled:opacity-40";
const select = "rounded border border-dim/40 bg-base px-1 disabled:opacity-60";

/** How each group reads in the panel. */
const groupLabels: Readonly<Record<Group, string>> = { everyone: "全員（未ログインも）", signedIn: "ログイン済みユーザー" };

/** The roles a group may hold: any but owner. */
const groupRoles = Role.all.filter((role) => role !== "owner");

/**
 * Puts `select` back to the role the session holds, after a change was submitted: the session predicts the command at
 * once, so this is the new role, or the old one when the command is refused, such as for the last owner, which would
 * otherwise leave the refused choice showing.
 */
const showHeld = (select: HTMLSelectElement, role: string | undefined) => {
  select.value = role ?? "";
};

/** One scope of the panel: its ID, its name, and the scopes above it, from the top. */
type Scope = { id: string; label: string; above: readonly string[] };

/**
 * The roles on the workspace and on the document of `chunk`, for listing, granting, changing and revoking, to
 * everyone, to signed-in users, and to each user. Only an owner of a scope changes its roles; the others see them. A role on the document adds to the one it inherits from
 * the workspace and cannot take it away, so the inherited role is shown beside it. A document without its own access
 * inherits everything, until an owner opens it.
 */
export function AccessPanel(props: {
  session: ClientSession;
  workspace: WorkspaceId;
  chunk: TextChunkId;
  onClose: () => void;
}) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const me = props.session.name;

  const document = createMemo(() => {
    revision();
    return (props.session.view({ kind: "textChunk", id: props.chunk }) as TextChunkState | undefined)?.document;
  });
  const scopes = createMemo((): Scope[] => {
    revision();
    const workspaceName = (props.session.view({ kind: "workspace", id: props.workspace }) as WorkspaceState | undefined)?.name;
    const list: Scope[] = [{ id: props.workspace, label: `ワークスペース「${workspaceName ?? "…"}」`, above: [] }];
    const id = document();
    if (id) {
      const document = props.session.view({ kind: "document", id }) as DocumentState | undefined;
      const owner = document && Referents.nameOfId(props.session, document.parent.id);
      list.push({ id, label: `ドキュメント「${owner ?? "…"}」`, above: [props.workspace] });
    }
    return list;
  });
  // The names of the scopes, and the access of each.
  useAggregates((): (Target | undefined)[] => {
    const id = document();
    return [
      { kind: "workspace", id: props.workspace },
      id ? { kind: "document", id } : undefined,
      ...scopes().map((scope): Target => ({ kind: "access", id: scope.id })),
    ];
  });

  return (
    <section class="p-3 bg-base border border-link/40 rounded flex flex-col gap-3"
      aria-label="権限設定"
    >
      <header class="flex items-center gap-2">
        <h3 class="font-bold text-sm">権限設定</h3>
        <button class="ml-auto text-sm text-dim hover:text-main"
          type="button"
          onClick={() => props.onClose()}
        >
          閉じる
        </button>
      </header>
      {/* Keyed by ID, since the list is built anew on each change: a scope's half-filled grant must survive it. */}
      <For each={scopes()} keyed={(scope) => scope.id}>
        {(scope) => <ScopeAccess session={props.session} scope={scope()} me={me} revision={revision} />}
      </For>
    </section>
  );
}

/** The roles of one scope, with the controls of an owner. */
function ScopeAccess(props: { session: ClientSession; scope: Scope; me: string | undefined; revision: () => number }) {
  const [user, setUser] = createSignal("");
  const [role, setRole] = createSignal<Role>("viewer");
  const target = () => ({ kind: "access", id: props.scope.id });

  const grants = createMemo(() => (props.revision(), Grants.on(props.session, props.scope.id)));
  const groupGrants = createMemo(() => (props.revision(), Grants.groupsOn(props.session, props.scope.id) ?? {}));
  const inheritedByGroup = (group: Group) => (props.revision(), Grants.groupRoleOf(props.session, props.scope.above, group));
  const inherited = (name: string) => (props.revision(), Grants.roleOf(props.session, props.scope.above, name));
  const owner = createMemo(() => {
    props.revision();
    return Grants.roleOf(props.session, [...props.scope.above, props.scope.id], props.me) === "owner";
  });
  const users = createMemo(() => (props.revision(), Grants.users(props.session, [...props.scope.above, props.scope.id])));

  const grant = (name: string, next: Role) => props.session.submit(target(), "grant", { user: name, role: next });
  const grantGroup = (group: Group, next: string) =>
    (next === ""
      ? props.session.submit(target(), "revokeGroup", { group })
      : props.session.submit(target(), "grantGroup", { group, role: next }));
  const add = () => {
    const name = user().trim();
    if (name === "") return;
    grant(name, role());
    setUser("");
  };

  return (
    <section class="flex flex-col gap-2"
      aria-label={`${props.scope.label} の権限`}
    >
      <h4 class="font-bold text-xs text-dim">{props.scope.label}</h4>
      <Show
        when={grants()}
        fallback={(
          <div class="flex flex-wrap items-center gap-2 text-sm text-dim">
            上の階層の権限を引き継いでいます
            <Show when={owner()}>
              <button class={button}
                type="button"
                onClick={() => props.me && props.session.submit(target(), "open", { scope: props.scope.id, owner: props.me })}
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
                  <Show when={props.scope.above.length > 0}>
                    <th class="pr-3 text-left font-normal">引き継いだ権限</th>
                  </Show>
                  <th class="pr-3 text-left font-normal">ここでの権限</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <For each={allGroups}>
                  {(group) => (
                    <tr>
                      <td class="pr-3 whitespace-nowrap">{groupLabels[group]}</td>
                      <Show when={props.scope.above.length > 0}>
                        <td class="pr-3 text-dim">{inheritedByGroup(group) ?? "—"}</td>
                      </Show>
                      <td class="pr-3">
                        <select class={select}
                          aria-label={`role of ${group}`}
                          disabled={!owner()}
                          onChange={(event) => {
                            grantGroup(group, event.currentTarget.value);
                            showHeld(event.currentTarget, Grants.groupsOn(props.session, props.scope.id)?.[group]);
                          }}
                        >
                          <option value="" selected={groupGrants()[group] === undefined}>—</option>
                          <For each={groupRoles}>
                            {(option) => <option value={option} selected={option === groupGrants()[group]}>{option}</option>}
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
                      <Show when={props.scope.above.length > 0}>
                        <td class="pr-3 text-dim">{inherited(name) ?? "—"}</td>
                      </Show>
                      <td class="pr-3">
                        <select class={select}
                          aria-label={`role of ${name}`}
                          disabled={!owner()}
                          onChange={(event) => {
                            grant(name, event.currentTarget.value as Role);
                            showHeld(event.currentTarget, Grants.on(props.session, props.scope.id)?.[name]);
                          }}
                        >
                          <Show when={current()[name] === undefined}>
                            <option value="" selected>—</option>
                          </Show>
                          <For each={Role.all}>
                            {(option) => <option value={option} selected={option === current()[name]}>{option}</option>}
                          </For>
                        </select>
                      </td>
                      <td>
                        <Show when={owner() && current()[name] !== undefined}>
                          <button class={button}
                            type="button"
                            aria-label={`revoke ${name}`}
                            onClick={() => props.session.submit(target(), "revoke", { user: name })}
                          >
                            外す
                          </button>
                        </Show>
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
            <Show when={props.scope.above.length > 0}>
              <p class="text-xs text-dim">ここでの権限は引き継いだ権限に加わるだけで、それより弱くはできません</p>
            </Show>
            <Show when={owner()}>
              <form class="flex flex-wrap items-center gap-2 text-sm"
                onSubmit={(event) => {
                  event.preventDefault();
                  add();
                }}
              >
                <input class="w-24 px-1 bg-base border border-dim/40 rounded"
                  aria-label="付与するユーザー"
                  placeholder="ユーザー名"
                  value={user()}
                  onInput={(event) => setUser(event.currentTarget.value)}
                />
                <select class={select}
                  aria-label="付与する権限"
                  onChange={(event) => setRole(event.currentTarget.value as Role)}
                >
                  <For each={Role.all}>{(option) => <option value={option} selected={option === role()}>{option}</option>}</For>
                </select>
                <button class={button}
                  type="submit"
                >付与</button>
              </form>
            </Show>
          </>
        )}
      </Show>
    </section>
  );
}
