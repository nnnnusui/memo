import { createEffect, createMemo, createSignal, For, Show } from "solid-js";

import type { LinkId, ReferentId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import type { ReferentState } from "@/core/domain/model/Referent";
import type { Target } from "@/shared/core/es/runtime/Command";
import { cn } from "@/web/fn/cn";
import { ButtonMutation } from "@/web/ui/ButtonMutation";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Annotate, type Step } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";
import type { ClientSession } from "@/web/sync/ClientSession";

import { OperationNote, useOperation } from "../operation";
import { useAggregates, useWatch } from "../subscription";
import { LinkKind } from "@/core/domain/model/Vocabulary";
import { IconButton } from "../IconButton";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { removeIcon } from "../icon/names";
import { StyleLinkButton } from "@/web/ui/style/StyleLinkButton";


const referentAt = (end: LinkState["source"]): ReferentId | undefined => (end.kind === "referent" ? end.id : undefined);

/**
 * Waits until the links that may use the relation are known, so that it never unmarks one in use. Unmarking goes
 * through `onUnmark`, so that the buttons around show where it stands; removing a use shows in the dialog, which covers
 * the page.
 */
export const UnmarkRelation = (props: { session: ClientSession; relation: ReferentState; onUnmark: (step: Step) => void }) => {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const labeled = useWatch(() => ({ kind: "linksLabeled", relation: props.relation.id }));
  const from = useWatch(() => ({ kind: "linksFrom", id: props.relation.id }));
  const to = useWatch(() => ({ kind: "linksTo", id: props.relation.id }));
  const ids = createMemo(() => [...new Set([...(labeled() ?? []), ...(from() ?? []), ...(to() ?? [])])]);
  useAggregates(() => ids().map((id): Target => ({ kind: "link", id })));
  const links = createMemo(() => (changeCount(), Referents.linksOf(props.session, ids())));
  const known = createMemo(() =>
    labeled() !== undefined && from() !== undefined && to() !== undefined && links().length === ids().length);
  const uses = createMemo(() => Relations.usesOf(props.relation.id, links()));
  const used = createMemo(() => uses().labeled.length + uses().properties.length > 0);
  useAggregates(() => [...uses().labeled, ...uses().properties].flatMap((link): Target[] =>
    [link.source, link.target].flatMap((end) => (end.kind === "referent" ? [{ kind: "referent", id: end.id }] : []))));
  const label = (end: LinkState["source"]) => {
    changeCount();
    const id = referentAt(end);
    return (id && Referents.nameOfId(props.session, id)) ?? "(missing)";
  };

  const removal = useOperation(props.session);
  const [open, setOpen] = createSignal(false);
  let dialog: HTMLDialogElement | undefined;
  createEffect(open, (shown) => {
    if (shown && !dialog?.open) dialog?.showModal();
    if (!shown && dialog?.open) dialog.close();
  });
  const unmark = () => {
    props.onUnmark(Annotate.unmarkAsRelation(props.relation.id));
    setOpen(false);
  };

  const Item = (item: { link: LinkState; text: string; remove: (link: LinkId) => Step }) => (
    <li class="flex items-center gap-2">
      <span>{item.text}</span>
      <IconButton class="ml-auto hover:text-accent"
        as={[StyleIconButton, ButtonMutation]}
        icon={removeIcon}
        label="削除"
        onApply={() => removal.send([item.remove(item.link.id)])}
      />
    </li>
  );

  return (
    <>
      <ButtonMutation class="text-xs"
        as={StyleLinkButton}
        disabled={!known()}
        title="関係のラベルとしては使わず、トピックとしてだけ扱う"
        onApply={() => (used() ? setOpen(true) : unmark())}
      >
        関係として使うのをやめる
      </ButtonMutation>
      <dialog
        class={cn(
          "max-w-md",
          "m-auto p-4 bg-base backdrop:bg-black/50 shadow-xl border border-main/30 rounded",
          "text-sm text-main",
        )}
        ref={(element) => (dialog = element)}
        aria-label="関係の解除"
        onClose={() => setOpen(false)}
      >
        <div class="flex flex-col gap-3">
          <h3 class="font-bold">「{Referents.nameOf(props.relation)}」を関係として使うのをやめる</h3>
          <Show
            when={used()}
            fallback={<p>もう使われていません。関係として使うのをやめられます。</p>}
          >
            <p>次の箇所で使われています。関係として使うのをやめるには、これらを削除してください。</p>
            <Show when={uses().labeled.length > 0}>
              <section class="flex flex-col gap-1">
                <h4 class="text-xs text-dim">この関係を示すもの</h4>
                <ul class="flex flex-col gap-1"
                  data-testid="relation-uses"
                >
                  <For each={uses().labeled}>
                    {(link) => (
                      <Item link={link}
                        text={`${label(link.source)} -(${Referents.nameOf(props.relation)})-> ${label(link.target)}`}
                        remove={Annotate.unrelate}
                      />
                    )}
                  </For>
                </ul>
              </section>
            </Show>
            <Show when={uses().properties.length > 0}>
              <section class="flex flex-col gap-1">
                <h4 class="text-xs text-dim">関係の性質</h4>
                <ul class="flex flex-col gap-1"
                  data-testid="relation-property-uses"
                >
                  <For each={uses().properties}>
                    {(link) => (
                      <Item link={link}
                        text={`${label(link.source)} ${link.kind === LinkKind.inverseOf ? "⇔" : "⊂"} ${label(link.target)}`}
                        remove={Annotate.undefine}
                      />
                    )}
                  </For>
                </ul>
              </section>
            </Show>
          </Show>
          <OperationNote session={props.session} operation={removal} />
          <div class="flex justify-end gap-2">
            <ButtonMutation class="text-xs"
              as={StyleLinkButton}
              disabled={used()}
              onApply={unmark}
            >
              関係として使うのをやめる
            </ButtonMutation>
            <button class="px-2 py-0.5 text-xs text-dim hover:text-main"
              type="button"
              onClick={() => setOpen(false)}
            >
              閉じる
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
};
