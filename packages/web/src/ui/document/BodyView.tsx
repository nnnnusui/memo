import { createContext, createMemo, For, Match, onSettled, Show, Switch, useContext, type ParentProps } from "solid-js";

import type { Block, DocumentState } from "@/core/domain/model/Document";
import { Details, type BlockId, type DocumentId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import { ReadOnly, useReadOnly } from "@/web/fn/context/ReadOnly";
import { Annotate } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ButtonMutation } from "../ButtonMutation";
import { OperationNote, useOperation, type Operation } from "../operation";
import { ReadFailureNote } from "../ReadFailure";
import { useAggregate, useDetails } from "../subscription";
import { TextChunkView } from "../TextChunkView";
import { useComparison } from "../history/Comparison";
import { useHistoryScope } from "../history/HistoryScope";
import { PastBodyView } from "../history/PastBodyView";
import { blockLevelKey } from "../levelColumns";
import { BlockToolbar } from "./BlockToolbar";
import { headingDepth, repeatedSection } from "./BodyLayout";
import { BodyGrid, Railed } from "./Rails";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import { HistoryToggle } from "../history/HistoryList";
import { IconButton } from "../IconButton";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { DomText } from "../editable/domText";
import type { KeyBinding } from "../keyGuide";
import { useFocusScope, useFocusTree } from "../focus";
import { RovingFocus } from "../rovingFocus";
import { StyleBlockBar } from "../style/StyleBlockBar";
import { StyleBlockRow } from "../style/StyleBlockRow";
import { StyleFocusedGroup } from "../style/StyleFocusedGroup";
import { StyleRailed } from "../style/StyleRailed";
import { StyleTextBlock } from "../style/StyleTextBlock";
import { addSectionIcon, addTextIcon, headingIcon, takeOutIcon, toSectionIcon } from "../icon/names";

type BlockProps = {
  session: ClientSession;
  document: DocumentId;
  block: Block;
  first: boolean;
  last: boolean;
  /** Whether the buttons that end the body are right below it. */
  atEnd: boolean;
  depth: number;
  ancestors: readonly ReferentId[];
  operation: Operation;
  onOpen: (referent: ReferentId) => void;
  /** What the body is embedded by. `undefined` for the outermost. */
  embeddedBy: EmbeddedBy | undefined;
};

type EmbeddedBy = { document: DocumentId; block: BlockId };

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

/** `side` goes before the name of each button, such as 直後に. */
const AddButtons = (p: { document: DocumentId; previous: BlockId | null; operation: Operation; side?: string }) => {
  const focus = useFocusRequest();
  const add = () => addBlock(focus, p.operation, p.document, p.previous);
  return (
    <>
      <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
        value="addText"
        icon={addTextIcon}
        label={`${p.side ?? ""}テキストを追加`}
        onApply={() => add().text()}
      />
      <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
        value="addSection"
        icon={addSectionIcon}
        label={`${p.side ?? ""}セクションを追加`}
        onApply={() => add().section()}
      />
    </>
  );
};

/** In a `BlockToolbar`, whose block has to be `relative`. Takes no room, so that the body is laid out as while it is read. */
const AddAfterBar = (p: { document: DocumentId; block: BlockId; operation: Operation }) => {
  const tree = useFocusTree();
  const scope = useFocusScope();
  const shown = () => scope !== null && (scope.kind === "container" ? tree.at(scope) : tree.within(scope));
  return (
    <Show when={shown()}>
      <RovingFocus class="col-start-2 absolute top-full right-0 z-10"
        as={[StyleBlockBar, StyleFocusedGroup]}
        role="toolbar"
        aria-label="直後に追加"
        // Pressing a button keeps the focus and the caret in the block until the one added takes them.
        onMouseDown={(event: MouseEvent) => event.preventDefault()}
      >
        <AddButtons document={p.document} previous={p.block} operation={p.operation} side="直後に" />
      </RovingFocus>
    </Show>
  );
};

const AddAtEnd = (p: { document: DocumentId; last: BlockId | null; operation: Operation }) => (
  <RovingFocus class="justify-self-start col-start-2 rounded flex gap-1"
    as={StyleFocusedGroup}
    role="toolbar"
    aria-label="末尾に追加"
  >
    <AddButtons document={p.document} previous={p.last} operation={p.operation} />
  </RovingFocus>
);

/** A held key adds one block. */
const addTextKey = (p: { guide: () => string | undefined; run: () => void }): KeyBinding => ({
  trigger: "Ctrl+Enter",
  guide: p.guide,
  run: (event) => {
    if (!event.repeat) p.run();
  },
});

/** What a comparison tells of a block of the present. */
const useCompared = (props: Pick<BlockProps, "document" | "block">) => {
  const comparison = useComparison();
  const since = () => (comparison?.side === "present" && comparison.marked() ? comparison.pastOf(props.document) : undefined);
  return {
    leveled: comparison !== null,
    /** The body that it is compared with, while the differences are marked. */
    since,
    change: () => (since()?.blocks.every(({ id }) => id !== props.block.id) ? "added" : undefined),
    level: () => (comparison ? blockLevelKey(props.block.id) : undefined),
  };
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
 * Backspace, pressed and not held, in an empty block removes it and moves the focus to the end of the text before it.
 */
function TextBlock(props: BlockProps & { block: Extract<Block, { kind: "text" }> }) {
  const readOnly = useReadOnly();
  const heading = () => StyleRef.is(props.block.style, "heading");
  const focus = useFocusRequest();
  const compared = useCompared(props);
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
  const empty = () =>
    props.session.view({ kind: "textChunk", id: props.block.chunk }) !== undefined
    && Referents.chars(props.session, props.block.chunk).length === 0;
  /** Has a draft being typed committed, as the focus leaves it. */
  const leave = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && content?.contains(active)) active.blur();
  };
  const toSection = () => {
    leave();
    if (!empty()) return;
    const added = Annotate.newSection(props.document, props.block.id);
    focus.ask(added.chunk);
    props.operation.send([...added.steps, Annotate.removeBlock(props.document, props.block.id)]);
  };
  /** Where an empty text that ends a section goes. Reads the draft being typed too. */
  const outside = () => {
    const text = content?.querySelector<HTMLElement>("[contenteditable=plaintext-only]");
    return props.last && !props.first && text && DomText.readText(text) === "" ? props.embeddedBy : undefined;
  };
  const moveOut = (to: EmbeddedBy) => {
    leave();
    const added = Annotate.newTextBlock(to.document, to.block);
    focus.ask(added.chunk);
    props.operation.send([...added.steps, Annotate.removeBlock(props.document, props.block.id)]);
  };
  const keys = [addTextKey({
    guide: () => {
      if (readOnly()) return undefined;
      return outside() ? "セクションの後へ出す" : "直後にテキストを追加";
    },
    run: () => {
      const to = outside();
      if (to) moveOut(to);
      else addBlock(focus, props.operation, props.document, props.block.id).text();
    },
  })];
  return (
    <BlockToolbar as={StyleTextBlock}
      keys={keys}
      data-level-key={compared.level()}
      enabled={!readOnly() && (props.first || heading() || empty())}
      data-block-style={props.block.style && StyleRef.key(props.block.style)}
      data-heading={heading() ? "" : undefined}
      data-depth={headingDepth(props.depth)}
      data-testid="text-block"
      actions={(
        <>
          <Show when={props.first || heading()}>
            <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
              value="heading"
              icon={headingIcon}
              label="見出し"
              aria-pressed={heading() ? "true" : "false"}
              onApply={() =>
                props.operation.send([Annotate.styleBlock(props.document, props.block.id, heading() ? null : StyleRef.system("heading"))])}
            />
          </Show>
          <Show when={empty() && !heading()}>
            <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
              value="toSection"
              icon={toSectionIcon}
              label="セクションにする"
              onApply={toSection}
            />
          </Show>
          <Show when={props.first && !heading()}>
            <AddButtons document={props.document} previous={null} operation={props.operation} side="直前に" />
          </Show>
        </>
      )}
    >
      <Railed shown={compared.change() !== undefined} change={compared.change()}>
        <div class="col-start-2 flex flex-col"
          ref={(element: HTMLElement) => (content = element)}
        >
          <TextChunkView session={props.session}
            chunk={props.block.chunk}
            placeholder={heading() ? "見出し" : undefined}
            leveled={compared.leveled}
            since={compared.since()}
            onOpen={props.onOpen}
            onBackspaceEmpty={remove}
          />
        </div>
      </Railed>
      <Show when={!readOnly() && !props.atEnd}>
        <AddAfterBar document={props.document} block={props.block.id} operation={props.operation} />
      </Show>
    </BlockToolbar>
  );
}

/** What changes the body is left out while it is only read. */
const EmbedActions = (props: BlockProps & { history: boolean; onHistory: () => void }) => {
  const readOnly = useReadOnly();
  return (
    <>
      <HistoryToggle open={props.history} onToggle={props.onHistory} />
      <Show when={!readOnly()}>
        <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
          value="takeOut"
          icon={takeOutIcon}
          label="セクションを外す"
          onApply={() => props.operation.send([Annotate.removeBlock(props.document, props.block.id)])}
        />
        <Show when={props.first}>
          <AddButtons document={props.document} previous={null} operation={props.operation} side="直前に" />
        </Show>
      </Show>
    </>
  );
};

/**
 * A referent already on the way down, the one whose body this is included, is not shown again, so that a cycle of
 * embeds stops at its first repeat.
 */
function EmbedBlock(props: BlockProps & { block: Extract<Block, { kind: "embed" }> }) {
  const readOnly = useReadOnly();
  const history = useHistoryScope();
  const compared = useCompared(props);
  const cycle = () => props.ancestors.includes(props.block.referent);
  useAggregate(() => (cycle() ? undefined : { kind: "referent", id: props.block.referent }));
  const state = createMemo(() => {
    return props.session.view({ kind: "referent", id: props.block.referent }) as { deleted: boolean } | undefined;
  });
  const focus = useFocusRequest();
  const keys = [addTextKey({
    guide: () => (readOnly() ? undefined : "セクションの直後にテキストを追加"),
    run: () => addBlock(focus, props.operation, props.document, props.block.id).text(),
  })];
  return (
    <BlockToolbar class="cursor-pointer"
      keys={keys}
      as={StyleRailed}
      data-level-key={compared.level()}
      enabled
      focusable="press"
      section
      data-testid="embed-block"
      actions={<EmbedActions {...props} history={history.has(props.block.referent)} onHistory={() => history.toggle(props.block.referent)} />}
    >
      <Railed shown change={compared.change()}>
        <StyleBlockRow as="section"
          aria-label={Referents.nameOfId(props.session, props.block.referent) ?? "セクション"}
        >
          <Switch>
            <Match when={cycle()}>
              <p class="col-start-2 text-sm text-dim">{repeatedSection}</p>
            </Match>
            <Match when={state()?.deleted}>
              <p class="col-start-2 text-sm text-dim">削除されたセクション</p>
            </Match>
            <Match when={state()}>
              <BodyInHistory session={props.session}
                referent={props.block.referent}
                depth={props.depth + 1}
                ancestors={props.ancestors}
                embeddedBy={{ document: props.document, block: props.block.id }}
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
        </StyleBlockRow>
      </Railed>
      <Show when={!readOnly() && !props.atEnd}>
        <AddAfterBar document={props.document} block={props.block.id} operation={props.operation} />
      </Show>
    </BlockToolbar>
  );
}

export type BodyProps = {
  session: ClientSession;
  referent: ReferentId;
  depth: number;
  ancestors: readonly ReferentId[];
  embeddedBy?: EmbeddedBy | undefined;
  onOpen: (referent: ReferentId) => void;
};

/**
 * The body as it is, or as it was after the entry chosen in the list that its history is in. Beside the present, that
 * column has the first alone, and the present in the other is only read.
 */
export const BodyInHistory = (props: BodyProps) => {
  const history = useHistoryScope();
  const comparison = useComparison();
  const entry = () => (comparison?.side !== "present" && history.has(props.referent) ? history.chosen() : undefined);
  const readOnly = useReadOnly();
  return (
    <Show when={entry()}
      fallback={(
        <ReadOnly value={() => comparison?.side === "past" || readOnly()}>
          <BodyView {...props} />
        </ReadOnly>
      )}
    >
      {(chosen) => (
        <ReadOnly value={() => (comparison ?? { readOnly }).readOnly()}>
          <PastBodyView {...props} entry={chosen()} />
        </ReadOnly>
      )}
    </Show>
  );
};

/**
 * `depth` sizes the headings. `ancestors` are the referents whose bodies show this one, outermost first, for stopping a
 * cycle of embeds.
 * @example
 *   <BodyView session={session} referent={memo} depth={0} ancestors={[]} onOpen={open} />
 */
export function BodyView(props: BodyProps) {
  const readOnly = useReadOnly();
  const details = useDetails(() => props.referent);
  const operation = useOperation(props.session);
  const blocks = createMemo((): readonly Block[] => {
    const id = details.document();
    return id ? (props.session.view({ kind: "document", id }) as DocumentState | undefined)?.blocks ?? [] : [];
  });
  const ancestors = createMemo(() => [...props.ancestors, props.referent]);
  const last = () => blocks().at(-1)?.id ?? null;
  const outermost = () => props.ancestors.length === 0;
  // Without a block nothing can have the focus, which the bar that adds after one needs.
  const ends = () => !readOnly() && (outermost() || blocks().length === 0);

  return (
    <ProvideFocusRequest>
      <BodyGrid nested={!outermost()}
        {...{ [bodyRootAttribute]: outermost() ? "" : undefined }}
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
                        first={index() === 0}
                        last={block().id === last()}
                        embeddedBy={props.embeddedBy}
                        atEnd={outermost() && block().id === last()}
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
                        last={block().id === last()}
                        embeddedBy={props.embeddedBy}
                        atEnd={outermost() && block().id === last()}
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
        <Show when={ends() ? details.document() : undefined}>
          {(document) => (
            <AddAtEnd document={document()} last={last()} operation={operation} />
          )}
        </Show>
        <OperationNote class="col-start-2"
          session={props.session}
          operation={operation}
        />
      </BodyGrid>
    </ProvideFocusRequest>
  );
}
