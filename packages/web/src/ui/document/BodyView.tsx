import { createMemo, For, Match, Show, Switch } from "solid-js";

import type { Block, DocumentState } from "@/core/domain/document/Document";
import type { DocumentId, ReferentId } from "@/core/domain/id";
import { headingStyle } from "@/core/domain/style/Style";
import { cn } from "@/web/fn/cn";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { createRevision } from "@/web/fn/createRevision";
import { Annotate } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ButtonMutation } from "../ButtonMutation";
import { OperationNote, useOperation, type Operation } from "../operation";
import { useAggregate, useDetails } from "../subscription";
import { TextChunkView } from "../TextChunkView";
import { BlockToolbar } from "./BlockToolbar";

const controlClass = "px-1.5 py-0.5 border border-dim/40 rounded text-xs text-dim hover:text-main";
/**
 * A row of a body's grid: a subgrid over both of its columns, the gutter on the left and the text on the right. The
 * grid of the outermost body is shared, through a subgrid at each level, by every body embedded in it, so the text of
 * a section lines up with the text around it instead of being indented. The rail of a section, its left border and
 * padding, widens the gutter rather than narrowing the text, so the rails of nested sections stand side by side in the
 * gutter and show the structure.
 */
const blockRowClass = "col-span-2 grid grid-cols-subgrid gap-y-2";
const actionClass = "px-2 py-1 rounded-md hover:bg-main/10 focus-visible:bg-main/10 whitespace-nowrap";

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

/** The actions that add a text block or a section, without a heading, right after `block`. */
const AddAfter = (p: { document: DocumentId; block: Block; operation: Operation }) => (
  <>
    <ButtonMutation class={actionClass}
      onApply={() => p.operation.send(Annotate.newTextBlock(p.document, p.block.id).steps)}
    >
      テキストを追加
    </ButtonMutation>
    <ButtonMutation class={actionClass}
      onApply={() => p.operation.send(Annotate.newSection(p.document, p.block.id).steps)}
    >
      セクションを追加
    </ButtonMutation>
  </>
);

/**
 * A text block: its text chunk, edited and annotated in place, sized as a heading when it is styled as one, with the
 * placeholder 見出し while a heading is empty. While the body is written, its toolbar makes the first block a heading
 * or a text block again, and adds a block after it. A block an edit leaves with no character, a space or a line break
 * counting as one, is removed once the focus leaves it, unless something was typed in it again meanwhile.
 */
function TextBlock(props: BlockProps & { block: Extract<Block, { kind: "text" }> }) {
  const readOnly = useReadOnly();
  const heading = () => props.block.style === headingStyle;
  let emptied = false;
  const removeIfEmpty = () => {
    if (!emptied) return;
    emptied = false;
    if (Referents.chars(props.session, props.block.chunk).length === 0) {
      props.operation.send([Annotate.removeBlock(props.document, props.block.id)]);
    }
  };
  // A heading is sized by how deep its body is embedded: the body of a page, then each level of sections.
  return (
    <BlockToolbar
      class={cn(
        blockRowClass,
        "data-[heading]:font-bold data-[heading]:text-lg data-[heading]:data-[depth=0]:text-2xl",
        "data-[heading]:data-[depth=1]:text-xl",
      )}
      enabled={!readOnly()}
      data-block-style={props.block.style}
      data-heading={heading() ? "" : undefined}
      data-depth={Math.min(props.depth, 2)}
      data-testid="text-block"
      onFocusOut={removeIfEmpty}
      actions={(
        <>
          <Show when={props.first || heading()}>
            <ButtonMutation class={cn(actionClass, "aria-pressed:bg-link/20 aria-pressed:text-link")}
              aria-pressed={heading() ? "true" : "false"}
              onApply={() =>
                props.operation.send([Annotate.styleBlock(props.document, props.block.id, heading() ? null : headingStyle)])}
            >
              見出し
            </ButtonMutation>
          </Show>
          <AddAfter document={props.document} block={props.block} operation={props.operation} />
        </>
      )}
    >
      <div class="col-start-2 flex flex-col">
        <TextChunkView session={props.session}
          chunk={props.block.chunk}
          placeholder={heading() ? "見出し" : undefined}
          onOpen={props.onOpen}
          onEmptied={() => (emptied = true)}
        />
      </div>
    </BlockToolbar>
  );
}

/**
 * An embed: the body of the referent it shows, in place and one level deeper, with a toolbar that removes it and adds
 * a block after it while the body is written, shown while its frame, focused by a click on its rail in the gutter or by
 * Tab, holds the focus. A referent already on the way down, the one whose body this is included, is not shown again,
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
    <BlockToolbar
      class={cn(
        blockRowClass,
        "data-[editable]:cursor-pointer",
        "pl-2 border-l-2 border-dim/30 data-[editable]:hover:border-dim/60 focus:border-link/60 outline-none",
      )}
      data-editable={readOnly() ? undefined : ""}
      enabled={!readOnly()}
      focusable
      data-testid="embed-block"
      actions={(
        <>
          <ButtonMutation class={actionClass}
            onApply={() => props.operation.send([Annotate.removeBlock(props.document, props.block.id)])}
          >
            セクションを外す
          </ButtonMutation>
          <AddAfter document={props.document} block={props.block} operation={props.operation} />
        </>
      )}
    >
      <section class={blockRowClass}
        aria-label={(revision(), Referents.nameOfId(props.session, props.block.referent)) ?? "セクション"}
      >
        <Switch>
          <Match when={cycle()}>
            <p class="col-start-2 text-sm text-dim">このセクションはすでに上に表示されているため、ここには表示しません</p>
          </Match>
          <Match when={state()?.deleted}>
            <p class="col-start-2 text-sm text-dim">削除されたセクション</p>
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
            <p class="col-start-2 text-sm text-dim">セクションを読み込んでいます</p>
          </Match>
        </Switch>
      </section>
    </BlockToolbar>
  );
}

/**
 * The body of `referent`, its details, as the blocks of its document in order: text blocks edited and annotated in
 * place, a heading sized by `depth`, and embeds shown in place one level deeper, each with its toolbar while it is
 * written, shown for the block that holds the focus. While it is written, a body ends with buttons that add a text block
 * or a section after its last block. The outermost body lays its blocks out on a grid of a gutter and the text, which
 * the bodies embedded in it share (see `blockRowClass`). `ancestors` are the referents whose bodies show this one,
 * outermost first, for stopping a cycle of embeds. Every embed is read with the body that shows it.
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
    <div class="data-[nested]:col-span-2 grid grid-cols-[auto_minmax(0,1fr)] data-[nested]:grid-cols-subgrid gap-y-2"
      data-nested={props.ancestors.length === 0 ? undefined : ""}
    >
      <For each={blocks()}
        keyed={(block) => block.id}
        fallback={<p class="col-start-2 text-sm text-dim">{details.known() ? "本文はまだありません" : "本文を読み込んでいます"}</p>}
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
      <Show when={readOnly() ? undefined : details.document()}>
        {(document) => (
          <div class="col-start-2 flex gap-1">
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
      <OperationNote class="col-start-2"
        session={props.session}
        operation={operation}
      />
    </div>
  );
}
