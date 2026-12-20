import { createMemo, createSignal, For, Show } from "solid-js";

import type { ReferentId, WorkspaceId } from "@/core/domain/id";
import type { ReferentState } from "@/core/domain/referent/Referent";
import { Referents } from "@/web/notes/Referents";
import { Annotate, type Step } from "@/web/notes/Annotate";
import { Relations } from "@/web/notes/Relations";

/** A relation picked by the user: an existing one, or a new one to create with the label typed. */
export type RelationChoice = { kind: "existing"; id: ReferentId; label: string } | { kind: "new"; label: string };

/**
 * The relation `choice` names, and the commands that create it first when it is new.
 * @example
 *   const { relation, steps } = resolveChoice({ kind: "new", label: "父親" }, workspace);
 */
export const resolveChoice = (choice: RelationChoice, workspace: WorkspaceId): { relation: ReferentId; steps: Step[] } => {
  if (choice.kind === "existing") return { relation: choice.id, steps: [] };
  return Annotate.newRelation(choice.label, workspace);
};

const chip = "px-2 py-0.5 rounded border border-link/50 text-sm text-link hover:bg-link/10";

/**
 * Picks a relation by typing: the relations whose label or alias matches what is typed, every relation when nothing
 * is, and a new relation labeled with the text when none is labeled so.
 */
export function RelationPicker(props: {
  relations: readonly ReferentState[];
  value: RelationChoice | undefined;
  onChange: (choice: RelationChoice | undefined) => void;
  label: string;
  /** Relations not to offer, such as the one an inverse is being picked for. */
  exclude?: readonly ReferentId[];
}) {
  const [text, setText] = createSignal("");
  const offered = createMemo(() =>
    Relations.candidates(props.relations, text()).filter((it) => !(props.exclude ?? []).includes(it.id)).slice(0, 8));
  const isNew = createMemo(() => {
    const typed = text().trim();
    return typed !== "" && !props.relations.some((it) => it.label === typed);
  });

  return (
    <div class="flex flex-col gap-1"
      role="group"
      aria-label={props.label}
    >
      <Show
        when={props.value}
        fallback={(
          <>
            <input class="px-2 py-0.5 bg-base border border-dim/40 focus:border-link rounded outline-none text-sm"
              aria-label={props.label}
              placeholder="関係の名前 (例: 父親)"
              value={text()}
              onInput={(event) => setText(event.currentTarget.value)}
            />
            <div class="flex flex-wrap gap-1">
              <For each={offered()}>
                {(relation) => (
                  <button class={chip}
                    type="button"
                    onClick={() => props.onChange({ kind: "existing", id: relation.id, label: Referents.nameOf(relation) })}
                  >
                    {Referents.nameOf(relation)}
                  </button>
                )}
              </For>
              <Show when={isNew()}>
                <button class={chip}
                  type="button"
                  onClick={() => props.onChange({ kind: "new", label: text().trim() })}
                >
                  新しい関係「{text().trim()}」
                </button>
              </Show>
            </div>
          </>
        )}
      >
        {(chosen) => (
          <div class="flex items-center gap-2 text-sm">
            <span class="px-2 py-0.5 bg-link/15 rounded text-link"
              data-testid="chosen-relation"
            >
              {Referents.nameOf(chosen())}{chosen().kind === "new" ? " (新規)" : ""}
            </span>
            <button class="text-dim hover:text-main"
              type="button"
              onClick={() => {
                setText("");
                props.onChange(undefined);
              }}
            >
              選び直す
            </button>
          </div>
        )}
      </Show>
    </div>
  );
}
