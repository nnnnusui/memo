import { createContext, createMemo, createSignal, For, Match, onSettled, Show, Switch, useContext, type ParentProps } from "solid-js";

import type { Block, DocumentState } from "@/core/domain/model/Document";
import { Details, type BlockId, type DocumentId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import { cn } from "@/web/fn/cn";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Annotate } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ButtonMutation } from "../ButtonMutation";
import { OperationNote, useOperation, type Operation } from "../operation";
import { ReadFailureNote } from "../ReadFailure";
import { useAggregate, useDetails } from "../subscription";
import { TextChunkView } from "../TextChunkView";
import { BodyHistory } from "../history/BodyHistory";
import { useHistoryColumn } from "../history/HistoryColumn";
import { BlockToolbar } from "./BlockToolbar";
import { StyleRef } from "@/core/domain/model/Vocabulary";

const controlClass = "px-1.5 py-0.5 border border-dim/40 rounded text-xs text-dim hover:text-main";
/**
 * The grid of the outermost body, the gutter on the left and the text on the right, is shared through a subgrid at each
 * level by every body embedded in it, so that the text of a section lines up with the text around it instead of being
 * indented. The rail of a section, its left border and padding, widens the gutter rather than narrowing the text, so
 * the rails of nested sections stand side by side there and show the structure.
 */
const blockRowClass = "col-span-2 grid grid-cols-subgrid gap-y-2";
const actionClass = "px-2 py-1 rounded-md hover:bg-main/10 focus-visible:bg-main/10 whitespace-nowrap";

type BlockProps = {
  session: ClientSession;
  document: DocumentId;
  block: Block;
  /** `null` for the first block. */
  previous: BlockId | null;
  first: boolean;
  depth: number;
  ancestors: readonly ReferentId[];
  operation: Operation;
  onOpen: (referent: ReferentId) => void;
};

/**
 * The text chunk whose block takes the focus once it is shown, as a block just added does: asked for before the command
 * that adds the block is sent, and taken by the block once it is on the page. The outermost body and those embedded in
 * it share one request.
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

const ProvideFocusRequest = (p: ParentProps) => (
  <FocusRequestContext value={useContext(FocusRequestContext) ?? createFocusRequest()}>{p.children}</FocusRequestContext>
);

const useFocusRequest = (): FocusRequest => {
  const request = useContext(FocusRequestContext);
  if (!request) throw new Error("useFocusRequest is used outside a BodyView");
  return request;
};

/** `previous` is `null` for the start. Asks for the focus on the new text block, a section's first. */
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

/** The outermost body is where the focus moves within from a removed block. */
const bodyRootAttribute = "data-body-root";

/**
 * Moves the focus to the end of the text before `from` in document order, so that it crosses into and out of sections
 * as the eye does. Nothing is focused when `from` is the first.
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
 * No block is added before a heading, as nothing comes before it. Backspace, pressed and not held, in an empty block
 * removes it and moves the focus to the end of the text before it.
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

/** What changes the body is left out while it is only read. */
const EmbedActions = (props: BlockProps & { history: boolean; onHistory: () => void }) => {
  const readOnly = useReadOnly();
  return (
    <>
      <button class={cn(actionClass, "aria-expanded:bg-link/20 aria-expanded:text-link")}
        type="button"
        aria-expanded={props.history ? "true" : "false"}
        onClick={() => props.onHistory()}
      >
        履歴
      </button>
      <Show when={!readOnly()}>
        <ButtonMutation class={actionClass}
          onApply={() => props.operation.send([Annotate.removeBlock(props.document, props.block.id)])}
        >
          セクションを外す
        </ButtonMutation>
        <AddBefore document={props.document} previous={props.previous} operation={props.operation} />
      </Show>
    </>
  );
};

/**
 * A referent already on the way down, the one whose body this is included, is not shown again, so that a cycle of
 * embeds stops at its first repeat.
 */
function EmbedBlock(props: BlockProps & { block: Extract<Block, { kind: "embed" }> }) {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const column = useHistoryColumn();
  const [inPlace, setInPlace] = createSignal(false);
  const history = () => (column ? column.referent() === props.block.referent : inPlace());
  const toggleHistory = () => (column ? column.toggle(props.block.referent) : setInPlace((open) => !open));
  const cycle = () => props.ancestors.includes(props.block.referent);
  useAggregate(() => (cycle() ? undefined : { kind: "referent", id: props.block.referent }));
  const state = createMemo(() => {
    changeCount();
    return props.session.view({ kind: "referent", id: props.block.referent }) as { deleted: boolean } | undefined;
  });
  return (
    <BlockToolbar class={cn(blockRowClass, "cursor-pointer pl-2 border-l-2 border-dim/30 focus:border-link/60 hover:border-dim/60 outline-none")}
      enabled
      focusable
      data-testid="embed-block"
      actions={<EmbedActions {...props} history={history()} onHistory={toggleHistory} />}
    >
      <section class={blockRowClass}
        aria-label={(changeCount(), Referents.nameOfId(props.session, props.block.referent)) ?? "セクション"}
      >
        <Show when={inPlace()}>
          <BodyHistory class="cursor-auto col-start-2 font-normal"
            session={props.session}
            referent={props.block.referent}
          />
        </Show>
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
 * `depth` sizes the headings. `ancestors` are the referents whose bodies show this one, outermost first, for stopping a
 * cycle of embeds.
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
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const readOnly = useReadOnly();
  const details = useDetails(() => props.referent);
  const operation = useOperation(props.session);
  const blocks = createMemo((): readonly Block[] => {
    changeCount();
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
