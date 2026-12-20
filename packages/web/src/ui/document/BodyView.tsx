import { createMemo, For, Match, Show, Switch } from "solid-js";

import type { Block, DocumentState } from "@/core/domain/document/Document";
import type { DocumentId, ReferentId } from "@/core/domain/id";
import { headingStyle } from "@/core/domain/style/Style";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { createRevision } from "@/web/fn/createRevision";
import { Annotate } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ButtonMutation } from "../ButtonMutation";
import { OperationNote, useOperation, type Operation } from "../operation";
import { useAggregate, useDetails } from "../subscription";
import { TextChunkView } from "../TextChunkView";
import { cn } from "@/web/fn/cn";

const controlClass = "px-1.5 py-0.5 border border-dim/40 rounded text-xs text-dim hover:text-main";

type BlockProps = {
  session: ClientSession;
  document: DocumentId;
  block: Block;
  first: boolean;
  depth: number;
  ancestors: readonly ReferentId[];
  operation: Operation;
  onOpen: (referent: ReferentId) => void;
};

/**
 * A text block: its text chunk, edited and annotated in place, sized as a heading when it is styled as one, with the
 * button that makes the first block a heading or a text block again while the body is written. An edit that leaves no
 * character in it, a space or a line break included, removes the block.
 */
function TextBlock(props: BlockProps & { block: Extract<Block, { kind: "text" }> }) {
  const readOnly = useReadOnly();
  const heading = () => props.block.style === headingStyle;
  // A heading is sized by how deep its body is embedded: the body of a page, then each level of sections.
  return (
    <div
      class={cn(
        "group",
        "flex flex-col gap-1",
        "data-[heading]:font-bold data-[heading]:text-lg data-[heading]:data-[depth=0]:text-2xl",
        "data-[heading]:data-[depth=1]:text-xl",
      )}
      data-block-style={props.block.style}
      data-heading={heading() ? "" : undefined}
      data-depth={Math.min(props.depth, 2)}
      data-testid="text-block"
    >
      <TextChunkView session={props.session}
        chunk={props.block.chunk}
        onOpen={props.onOpen}
        onEmptied={() => props.operation.send([Annotate.removeBlock(props.document, props.block.id)])}
      />
      <Show when={!readOnly()}>
        <div class="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 flex gap-1 font-normal">
          <Show when={props.first || heading()}>
            <ButtonMutation class={controlClass}
              aria-pressed={heading() ? "true" : "false"}
              onApply={() =>
                props.operation.send([Annotate.styleBlock(props.document, props.block.id, heading() ? null : headingStyle)])}
            >
              見出し
            </ButtonMutation>
          </Show>
        </div>
      </Show>
    </div>
  );
}

/**
 * An embed: the body of the referent it shows, in place and one level deeper, with the button that removes it while
 * the body is written. A referent already on the way down, the one whose body this is included, is not shown again,
 * so a cycle of embeds stops at its first repeat; one that is deleted or not read shows so.
 */
function EmbedBlock(props: BlockProps & { block: Extract<Block, { kind: "embed" }> }) {
  const readOnly = useReadOnly();
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const cycle = () => props.ancestors.includes(props.block.referent);
  useAggregate(() => (cycle() ? undefined : { kind: "referent", id: props.block.referent }));
  const state = createMemo(() => {
    revision();
    return props.session.view({ kind: "referent", id: props.block.referent }) as { deleted: boolean } | undefined;
  });
  return (
    <section class="pl-3 border-l-2 border-dim/30 flex flex-col gap-1"
      aria-label={(revision(), Referents.nameOfId(props.session, props.block.referent)) ?? "セクション"}
      data-testid="embed-block"
    >
      <Switch>
        <Match when={cycle()}>
          <p class="text-sm text-dim">このセクションはすでに上に表示されているため、ここには表示しません</p>
        </Match>
        <Match when={state()?.deleted}>
          <p class="text-sm text-dim">削除されたセクション</p>
        </Match>
        <Match when={state()}>
          <BodyView session={props.session}
            referent={props.block.referent}
            depth={props.depth + 1}
            ancestors={props.ancestors}
            onOpen={props.onOpen}
          />
        </Match>
        <Match when={true}>
          <p class="text-sm text-dim">セクションを読み込んでいます</p>
        </Match>
      </Switch>
      <Show when={!readOnly()}>
        <div>
          <ButtonMutation class={controlClass}
            onApply={() => props.operation.send([Annotate.removeBlock(props.document, props.block.id)])}
          >
            セクションを外す
          </ButtonMutation>
        </div>
      </Show>
    </section>
  );
}

/**
 * The body of `referent`, its details, as the blocks of its document in order: text blocks edited and annotated in
 * place, a heading sized by `depth`, and embeds shown in place one level deeper. While it is written, buttons after
 * the blocks add a text block or a section, without a heading, after the last block. `ancestors` are the
 * referents whose bodies show this one, outermost first, for stopping a cycle of embeds. Every embed is read with the
 * body that shows it.
 * @example
 *   <BodyView session={session} referent={memo} depth={0} ancestors={[]} onOpen={open} />
 */
export function BodyView(props: {
  session: ClientSession;
  referent: ReferentId;
  depth: number;
  ancestors: readonly ReferentId[];
  onOpen: (referent: ReferentId) => void;
}) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const readOnly = useReadOnly();
  const details = useDetails(() => props.referent);
  const operation = useOperation(props.session);
  const blocks = createMemo((): readonly Block[] => {
    revision();
    const id = details.document();
    return id ? (props.session.view({ kind: "document", id }) as DocumentState | undefined)?.blocks ?? [] : [];
  });
  const ancestors = createMemo(() => [...props.ancestors, props.referent]);
  const last = () => blocks().at(-1)?.id ?? null;

  return (
    <div class="flex flex-col gap-2">
      <For each={blocks()}
        keyed={(block) => block.id}
        fallback={<p class="text-sm text-dim">{details.known() ? "本文はまだありません" : "本文を読み込んでいます"}</p>}
      >
        {(block, index) => (
          <Show when={details.document()}>
            {(document) => (
              <Switch>
                <Match when={block().kind === "text" ? block() as Extract<Block, { kind: "text" }> : undefined}>
                  {(text) => (
                    <TextBlock session={props.session}
                      document={document()}
                      block={text()}
                      first={index() === 0}
                      depth={props.depth}
                      ancestors={ancestors()}
                      operation={operation}
                      onOpen={props.onOpen}
                    />
                  )}
                </Match>
                <Match when={block().kind === "embed" ? block() as Extract<Block, { kind: "embed" }> : undefined}>
                  {(embed) => (
                    <EmbedBlock session={props.session}
                      document={document()}
                      block={embed()}
                      first={index() === 0}
                      depth={props.depth}
                      ancestors={ancestors()}
                      operation={operation}
                      onOpen={props.onOpen}
                    />
                  )}
                </Match>
              </Switch>
            )}
          </Show>
        )}
      </For>
      <Show when={!readOnly() ? details.document() : undefined}>
        {(document) => (
          <div class="flex gap-1">
            <ButtonMutation class={controlClass}
              onApply={() => operation.send(Annotate.newTextBlock(document(), last()).steps)}
            >
              テキストを追加
            </ButtonMutation>
            <ButtonMutation class={controlClass}
              onApply={() => operation.send(Annotate.newSection(document(), last()).steps)}
            >
              セクションを追加
            </ButtonMutation>
          </div>
        )}
      </Show>
      <OperationNote session={props.session} operation={operation} />
    </div>
  );
}
