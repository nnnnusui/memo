import { createContext, createMemo, For, Match, onSettled, Show, Switch, useContext, type ParentProps } from "solid-js";

import type { Block, DocumentState } from "@/core/domain/model/Document";
import { Details, type BlockId, type DocumentId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import { cn } from "@/web/fn/cn";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { createRevision } from "@/web/fn/createRevision";
import { Annotate } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ButtonMutation } from "../ButtonMutation";
import { OperationNote, useOperation, type Operation } from "../operation";
import { ReadFailureNote } from "../ReadFailure";
import { useAggregate, useDetails } from "../subscription";
import { TextChunkView } from "../TextChunkView";
import { BlockToolbar } from "./BlockToolbar";
import { StyleRef } from "@/core/domain/model/Vocabulary";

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
  /** The block before this one in its body, `null` for the first. */
  previous: BlockId | null;
  first: boolean;
  depth: number;
  ancestors: readonly ReferentId[];
  operation: Operation;
  onOpen: (referent: ReferentId) => void;
};

/**
 * The text chunk whose block takes the focus once it is shown, as a block just added does: asked for before the command
 * that adds the block is sent, and taken by the block once it is on the page. One request at a time, shared by the
 * outermost body and the bodies embedded in it.
 */
type FocusRequest = { ask: (chunk: TextChunkId) => void; take: (chunk: TextChunkId) => boolean };

const FocusRequestContext = createContext<FocusRequest | null>(null);

const createFocusRequest = (): FocusRequest => {
  let asked: TextChunkId | undefined;
  return {
    ask: (chunk) => (asked = chunk),
    take: (chunk) => {
      if (asked !== chunk) return false;
      asked = undefined;
      return true;
    },
  };
};

/** Provides the request of the nearest body around, or a new one in the outermost body. */
const ProvideFocusRequest = (p: ParentProps) => (
  <FocusRequestContext value={useContext(FocusRequestContext) ?? createFocusRequest()}>{p.children}</FocusRequestContext>
);

const useFocusRequest = (): FocusRequest => {
  const request = useContext(FocusRequestContext);
  if (!request) throw new Error("useFocusRequest is used outside a BodyView");
  return request;
};

/**
 * Sends the commands that add a text block or a section, without a heading, after `previous`, `null` for the start,
 * asking for the focus on the new text block, a section's first.
 */
const addBlock = (focus: FocusRequest, operation: Operation, document: DocumentId, previous: BlockId | null) => ({
  text: () => {
    const added = Annotate.newTextBlock(document, previous);
    focus.ask(added.chunk);
    return operation.send(added.steps);
  },
  section: () => {
    const added = Annotate.newSection(document, previous);
    focus.ask(added.chunk);
    return operation.send(added.steps);
  },
});

/** The actions that add a text block or a section, without a heading, right before a block, after `previous`. */
const AddBefore = (p: { document: DocumentId; previous: BlockId | null; operation: Operation }) => {
  const focus = useFocusRequest();
  const add = () => addBlock(focus, p.operation, p.document, p.previous);
  return (
    <>
      <ButtonMutation class={actionClass}
        onApply={() => add().text()}
      >直前にテキストを追加</ButtonMutation>
      <ButtonMutation class={actionClass}
        onApply={() => add().section()}
      >直前にセクションを追加</ButtonMutation>
    </>
  );
};

/** The actions that end a body being written, adding a text block or a section, without a heading, after `last`. */
const AddAtEnd = (p: { document: DocumentId; last: BlockId | null; operation: Operation }) => {
  const focus = useFocusRequest();
  const add = () => addBlock(focus, p.operation, p.document, p.last);
  return (
    <div class="col-start-2 flex gap-1">
      <ButtonMutation class={controlClass}
        onApply={() => add().text()}
      >テキストを追加</ButtonMutation>
      <ButtonMutation class={controlClass}
        onApply={() => add().section()}
      >セクションを追加</ButtonMutation>
    </div>
  );
};

/** The attribute that marks the outermost body, within which the focus moves from a removed block. */
const bodyRootAttribute = "data-body-root";

/**
 * Moves the focus to the end of the text before `from`, an editable text, in the outermost body around it, in document
 * order, so that it crosses into and out of sections as the eye does. Nothing is focused when `from` is the first.
 */
const focusPreviousText = (from: Element) => {
  const root = from.closest(`[${bodyRootAttribute}]`);
  if (!root) return;
  const texts = [...root.querySelectorAll<HTMLElement>("[contenteditable=plaintext-only]")];
  const previous = texts[texts.findIndex((text) => text === from) - 1];
  if (!previous) return;
  previous.focus();
  const selection = previous.ownerDocument.getSelection();
  selection?.selectAllChildren(previous);
  selection?.collapseToEnd();
};

/**
 * A text block: its text chunk, edited and annotated in place, sized as a heading when it is styled as one, with the
 * placeholder 見出し while a heading is empty. While the body is written, its toolbar makes the first block a heading
 * or a text block again, and adds a block right before it unless it is a heading, which nothing comes before. A block
 * just added takes the focus once it is shown. Backspace pressed, not held, in an empty block removes it and moves the
 * focus to the end of the text before it.
 */
function TextBlock(props: BlockProps & { block: Extract<Block, { kind: "text" }> }) {
  const readOnly = useReadOnly();
  const heading = () => StyleRef.is(props.block.style, "heading");
  const focus = useFocusRequest();
  let content: HTMLElement | undefined;
  // Taken after a frame and only by a block on the page, as the body of a section just added is first built while its
  // view is on the way and then built again, the first build never attached.
  onSettled(() => {
    requestAnimationFrame(() => {
      if (!content?.isConnected || !focus.take(props.block.chunk)) return;
      content.querySelector<HTMLElement>("[contenteditable=plaintext-only]")?.focus();
    });
  });
  const remove = () => {
    const active = document.activeElement;
    if (active) focusPreviousText(active);
    props.operation.send([Annotate.removeBlock(props.document, props.block.id)]);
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
      data-block-style={props.block.style && StyleRef.key(props.block.style)}
      data-heading={heading() ? "" : undefined}
      data-depth={Math.min(props.depth, 2)}
      data-testid="text-block"
      actions={(
        <>
          <Show when={props.first || heading()}>
            <ButtonMutation class={cn(actionClass, "aria-pressed:bg-link/20 aria-pressed:text-link")}
              aria-pressed={heading() ? "true" : "false"}
              onApply={() =>
                props.operation.send([Annotate.styleBlock(props.document, props.block.id, heading() ? null : StyleRef.system("heading"))])}
            >
              見出し
            </ButtonMutation>
          </Show>
          <Show when={!heading()}>
            <AddBefore document={props.document} previous={props.previous} operation={props.operation} />
          </Show>
        </>
      )}
    >
      <div class="col-start-2 flex flex-col"
        ref={(element: HTMLElement) => (content = element)}
      >
        <TextChunkView session={props.session}
          chunk={props.block.chunk}
          placeholder={heading() ? "見出し" : undefined}
          onOpen={props.onOpen}
          onBackspaceEmpty={remove}
        />
      </div>
    </BlockToolbar>
  );
}

/**
 * An embed: the body of the referent it shows, in place and one level deeper, with a toolbar that removes it and adds a
 * block right before it while the body is written, shown while its frame, focused by a click on its rail in the gutter
 * or by Tab, holds the focus. A referent already on the way down, the one whose body this is included, is not shown
 * again, so a cycle of embeds stops at its first repeat; one that is deleted or not read shows so.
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
          <AddBefore document={props.document} previous={props.previous} operation={props.operation} />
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
            <div class="col-start-2 flex flex-col gap-1">
              <p class="text-sm text-dim">セクションを読み込んでいます</p>
              <ReadFailureNote session={props.session} topics={[`referent:${props.block.referent}`]} />
            </div>
          </Match>
        </Switch>
      </section>
    </BlockToolbar>
  );
}

/**
 * The body of `referent`, its details, as the blocks of its document in order: text blocks edited and annotated in
 * place, a heading sized by `depth`, and embeds shown in place one level deeper, each with its toolbar while it is
 * written, shown for the block that holds the focus. While it is written, a body ends with buttons that add a text
 * block or a section after its last block. The outermost body lays its blocks out on a grid of a gutter and the text,
 * which the bodies embedded in it share (see `blockRowClass`). `ancestors` are the referents whose bodies show this
 * one, outermost first, for stopping a cycle of embeds. Every embed is read with the body that shows it.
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
    <ProvideFocusRequest>
      <div class="data-[nested]:col-span-2 grid grid-cols-[auto_minmax(0,1fr)] data-[nested]:grid-cols-subgrid gap-y-2"
        data-nested={props.ancestors.length === 0 ? undefined : ""}
        {...{ [bodyRootAttribute]: props.ancestors.length === 0 ? "" : undefined }}
      >
        <ReadFailureNote class="col-start-2"
          session={props.session}
          topics={[`referent:${props.referent}`, `document:${Details.of(props.referent)}`]}
        />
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
                        previous={blocks()[index() - 1]?.id ?? null}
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
                        previous={blocks()[index() - 1]?.id ?? null}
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
            <AddAtEnd document={document()} last={last()} operation={operation} />
          )}
        </Show>
        <OperationNote class="col-start-2"
          session={props.session}
          operation={operation}
        />
      </div>
    </ProvideFocusRequest>
  );
}
