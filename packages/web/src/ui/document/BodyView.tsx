import { createContext, createMemo, For, Match, onSettled, Show, Switch, untrack, useContext } from "solid-js";

import type { Block, DocumentState } from "@/core/domain/model/Document";
import { Details, type BlockId, type DocumentId, type ReferentId } from "@/core/domain/id";
import { ReadOnly, useReadOnly } from "@/web/fn/context/ReadOnly";
import { Annotate } from "@/web/notes/Annotate";
import { Nesting, type BlockAt, type NestingMove } from "@/web/notes/Nesting";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ButtonMutation } from "../ButtonMutation";
import { OperationNote, useOperation, type Operation } from "../operation";
import { blockAttribute, chunkAttribute } from "../undo/showPlace";
import { ReadFailureNote } from "../ReadFailure";
import { useAggregate, useDetails } from "../subscription";
import { TextChunkView } from "../TextChunkView";
import { useComparison } from "../history/Comparison";
import { noBody } from "../diff/BodyDiff";
import { useHistoryScope } from "../history/HistoryScope";
import { PastBodyView } from "../history/PastBodyView";
import { blockLevelKey } from "../levelColumns";
import { BlockClipboard, useClipboardKeys } from "./BlockClipboard";
import { MoveButtons, MoveHereButton, ProvideBlockMoves, useBlockMoves } from "./BlockMoves";
import { BlockSlot, ProvideBlockSorting, SortableBlocks, TextGrip } from "./BlockSorting";
import { BlockToolbars } from "./BlockToolbars";
import { headingDepth, repeatedSection } from "./BodyLayout";
import { InsertionHint } from "./InsertionHint";
import { NestingKeyHints } from "./NestingKeyHints";
import { ProvideHeldText, useHeldText } from "./HeldText";
import { BodyGrid, Railed } from "./Rails";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import { HistoryToggle } from "../history/HistoryList";
import { IconButton } from "../IconButton";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { StyleMovable } from "@/web/ui/style/StyleMovable";
import { DomText } from "../editable/domText";
import type { KeyBinding } from "../keyGuide";
import { RovingFocus } from "../rovingFocus";
import { StyleBlockRow } from "../style/StyleBlockRow";
import { StyleFocusedGroup } from "../style/StyleFocusedGroup";
import { StyleRailed } from "../style/StyleRailed";
import { StyleTextBlock } from "../style/StyleTextBlock";
import { addSectionIcon, addTextIcon, deeperIcon, headingIcon, shallowerIcon, takeOutIcon } from "../icon/names";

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
  /** Where the section that has the body is embedded. `undefined` in the outermost. */
  section: BlockAt | undefined;
};

const atOf = (props: BlockProps): BlockAt => ({ document: props.document, block: props.block.id, section: props.section });

const describeMove = {
  wrap: "新しいセクションにする",
  join: "前のセクションに入れる",
  split: "次のセクションにする",
  leave: "セクションの外へ出す",
} as const satisfies Record<NestingMove["kind"], string>;

/** Of a body. `section` is where the section that has it is embedded, `undefined` for the outermost. */
type BodyPlace = Pick<BlockAt, "document" | "section">;

/** `previous` is `null` for the start. `side` goes before the name of each button, such as 直後に. */
const AddButtons = (p: BodyPlace & { previous: BlockId | null; operation: Operation; side?: string }) => {
  const held = useHeldText();
  const add = (alone: boolean) => held.add(p.operation, Nesting.place(p, p.previous, alone));
  return (
    <>
      <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
        value="addText"
        icon={addTextIcon}
        label={`${p.side ?? ""}テキストを追加`}
        onApply={() => add(false)}
      />
      {/* A section does not start with a section. */}
      <Show when={p.previous !== null || !p.section}>
        <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
          value="addSection"
          icon={addSectionIcon}
          label={`${p.side ?? ""}セクションを追加`}
          onApply={() => add(true)}
        />
      </Show>
      <MoveHereButton place={{ document: p.document, section: p.section, after: p.previous }} side={p.side} />
    </>
  );
};

/** For a body without a block, in which nothing can have the focus. */
const AddFirst = (p: BodyPlace & { operation: Operation }) => (
  <RovingFocus class="justify-self-start col-start-2 relative rounded flex gap-1"
    as={StyleFocusedGroup}
    role="toolbar"
    aria-label="最初のブロックを追加"
  >
    <AddButtons document={p.document} section={p.section} previous={null} operation={p.operation} />
  </RovingFocus>
);

/** A held key acts once, as what it does moves the focus to a block that it would act on again. */
const onceKey = (p: Pick<KeyBinding, "trigger" | "guide" | "blocks"> & { run: () => void }): KeyBinding => ({
  ...p,
  run: (event) => {
    if (!event.repeat) p.run();
  },
});

/** Whether a section around was added as a whole since the past of a comparison, which marks all in it. */
const AddedContext = createContext<() => boolean>(() => false);

/** What a comparison tells of a block of the present. */
const useCompared = (props: Pick<BlockProps, "document" | "block">) => {
  const comparison = useComparison();
  const history = useHistoryScope();
  const added = useContext(AddedContext);
  const since = () => {
    if (comparison?.side !== "present" || !history.marked()) return undefined;
    return added() ? noBody : comparison.pastOf(props.document);
  };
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
  const held = useHeldText();
  const moves = useBlockMoves();
  const dragged = SortableBlocks.useDragged();
  // A block keeps its text chunk.
  const chunk = untrack(() => props.block.chunk);
  const compared = useCompared(props);
  let content: HTMLElement | undefined;
  // Taken after a frame and only by a block on the page, as the body of a section just added is first built while its
  // view is on the way and then built again, the first build never attached.
  onSettled(() => {
    requestAnimationFrame(() => {
      if (!content?.isConnected || !held.takeFocus(props.block.chunk)) return;
      content.querySelector<HTMLElement>("[contenteditable=plaintext-only]")?.focus();
    });
  });
  const remove = () => {
    const active = document.activeElement;
    if (active) focusPreviousText(active);
    held.remove(props.operation, props.block.chunk, atOf(props));
  };
  /** Has a draft being typed committed, as the focus leaves it. */
  const leave = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && content?.contains(active)) active.blur();
  };
  const textElement = () => content?.querySelector<HTMLElement>("[contenteditable=plaintext-only]") ?? undefined;
  /** Reads the draft being typed too. */
  const emptyNow = () => {
    const text = textElement();
    return text !== undefined && DomText.readText(text) === "";
  };
  const moveOf = (by: "deeper" | "shallower") => held.moveOf(props.block.chunk, atOf(props), by);
  const move = (by: "deeper" | "shallower") => {
    const isEmpty = emptyNow();
    if (isEmpty) leave();
    const moved = moveOf(by);
    if (!moved) return;
    if (isEmpty) held.move(props.operation, props.block.chunk, atOf(props), moved);
    else moves.nest(atOf(props), moved);
  };
  const guideOf = (by: "deeper" | "shallower"): string | undefined => {
    const moved = moveOf(by);
    return moved && describeMove[moved.kind];
  };
  /** With the caret in it, rather than the focus in a toolbar, where the arrow keys choose an item. */
  const nestable = () => held.has(props.block.chunk) && !readOnly() && document.activeElement === textElement() && emptyNow();
  const keys = [onceKey({
    trigger: "→",
    guide: () => (nestable() ? guideOf("deeper") : undefined),
    run: () => move("deeper"),
  }), onceKey({
    trigger: "←",
    guide: () => (nestable() ? guideOf("shallower") : undefined),
    run: () => move("shallower"),
  }), onceKey({
    trigger: "Ctrl+Enter",
    guide: () => (readOnly() || emptyNow() ? undefined : "直後にテキストを追加"),
    blocks: () => !readOnly(),
    run: () => held.add(props.operation, Nesting.place(props, props.block.id, false)),
  }), ...useClipboardKeys(() => atOf(props), () => !readOnly())];
  const addAfter = () => (
    <AddButtons document={props.document} previous={props.block.id} section={props.section} operation={props.operation} side="直後に" />
  );
  return (
    <SortableBlocks.Item as={[BlockToolbars, StyleMovable, StyleTextBlock]}
      id={props.block.id}
      keys={keys}
      {...{ [chunkAttribute]: props.block.chunk, [blockAttribute]: props.block.id }}
      data-picked={moves.isPicked(atOf(props)) ? "" : undefined}
      data-level-key={compared.level()}
      enabled={!readOnly() && !dragged()}
      onLeave={() => held.send(chunk)}
      data-block-style={props.block.style && StyleRef.key(props.block.style)}
      data-heading={heading() ? "" : undefined}
      data-depth={headingDepth(props.depth)}
      data-testid="text-block"
      above={() => (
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
          <Show when={!heading()}>
            <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
              value="shallower"
              icon={shallowerIcon}
              label="字上げ"
              title={guideOf("shallower") ?? "字上げ"}
              disabled={guideOf("shallower") === undefined}
              onApply={() => move("shallower")}
            />
            <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
              value="deeper"
              icon={deeperIcon}
              label="字下げ"
              title={guideOf("deeper") ?? "字下げ"}
              disabled={guideOf("deeper") === undefined}
              onApply={() => move("deeper")}
            />
          </Show>
          <Show when={!heading()}>
            <AddButtons document={props.document} previous={props.previous} section={props.section} operation={props.operation} side="直前に" />
            <MoveButtons at={atOf(props)} />
          </Show>
        </>
      )}
      below={addAfter}
    >
      <Show when={!readOnly() && moves.moves(atOf(props))}><TextGrip onPress={() => textElement()?.focus()} /></Show>
      <Railed over shown={compared.change() !== undefined} change={compared.change()}>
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
      <BlockClipboard at={atOf(props)} enabled={!readOnly()} />
      <InsertionHint />
      <NestingKeyHints />
    </SortableBlocks.Item>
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
          onApply={() => props.operation.send(Nesting.remove(props.session, atOf(props)))}
        />
        <AddButtons document={props.document} previous={props.previous} section={props.section} operation={props.operation} side="直前に" />
        <MoveButtons at={atOf(props)} />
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
  const held = useHeldText();
  const moves = useBlockMoves();
  const dragged = SortableBlocks.useDragged();
  const keys = [onceKey({
    trigger: "Ctrl+Enter",
    guide: () => (readOnly() ? undefined : "セクションの直後にテキストを追加"),
    run: () => held.add(props.operation, Nesting.place(props, props.block.id, false)),
  }), ...useClipboardKeys(() => atOf(props), () => !readOnly())];
  const addAfter = () => (
    <AddButtons document={props.document} previous={props.block.id} section={props.section} operation={props.operation} side="直後に" />
  );
  return (
    <SortableBlocks.Item class="cursor-pointer"
      id={props.block.id}
      keys={keys}
      as={[BlockToolbars, StyleMovable, StyleRailed]}
      {...{ [blockAttribute]: props.block.id }}
      data-picked={moves.isPicked(atOf(props)) ? "" : undefined}
      data-level-key={compared.level()}
      enabled={!dragged()}
      focusable="press"
      section
      data-testid="embed-block"
      above={() => <EmbedActions {...props} history={history.has(props.block.referent)} onHistory={() => history.toggle(props.block.referent)} />}
      below={readOnly() ? undefined : addAfter}
    >
      <Railed as={readOnly() ? "div" : SortableBlocks.Grip} shown change={compared.change()}>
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
              <AddedContext value={() => compared.change() === "added"}>
                <BodyInHistory session={props.session}
                  referent={props.block.referent}
                  depth={props.depth + 1}
                  ancestors={props.ancestors}
                  section={atOf(props)}
                  onOpen={props.onOpen}
                />
              </AddedContext>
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
      <BlockClipboard at={atOf(props)} enabled={!readOnly()} />
      <InsertionHint />
    </SortableBlocks.Item>
  );
}

export type BodyProps = {
  session: ClientSession;
  referent: ReferentId;
  depth: number;
  ancestors: readonly ReferentId[];
  section?: BlockAt | undefined;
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
  const outermost = () => props.ancestors.length === 0;
  let root: HTMLElement | undefined;

  return (
    <ProvideHeldText session={props.session}>
      <ProvideBlockMoves session={props.session} operation={operation} root={() => root}>
        <ProvideBlockSorting session={props.session} root={() => root}>
          <BodyGrid nested={!outermost()}
            ref={(element) => (root = element)}
            {...{ [bodyRootAttribute]: outermost() ? "" : undefined }}
          >
            <ReadFailureNote class="col-start-2"
              session={props.session}
              topics={[`referent:${props.referent}`, `document:${Details.of(props.referent)}`]}
            />
            <SortableBlocks.List of={{ document: details.document() ?? Details.of(props.referent), section: props.section }}>
              <BlockSlot after={null} />
              <For each={blocks()}
                keyed={(block) => block.id}
                fallback={<p class="col-start-2 text-sm text-dim">{details.known() ? "本文はまだありません" : "本文を読み込んでいます"}</p>}
              >
                {(block, index) => (
                  <Show when={details.document()}>
                    {(document) => (
                      <>
                        <Switch>
                          <Match when={block().kind === "text" ? block() as Extract<Block, { kind: "text" }> : undefined}>
                            {(text) => (
                              <TextBlock session={props.session}
                                document={document()}
                                block={text()}
                                previous={blocks()[index() - 1]?.id ?? null}
                                first={index() === 0}
                                section={props.section}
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
                                section={props.section}
                                depth={props.depth}
                                ancestors={ancestors()}
                                operation={operation}
                                onOpen={props.onOpen}
                              />
                            )}
                          </Match>
                        </Switch>
                        <BlockSlot after={block().id} />
                      </>
                    )}
                  </Show>
                )}
              </For>
            </SortableBlocks.List>
            <Show when={!readOnly() && blocks().length === 0 ? details.document() : undefined}>
              {(document) => (
                <AddFirst document={document()} section={props.section} operation={operation} />
              )}
            </Show>
            <OperationNote class="col-start-2"
              session={props.session}
              operation={operation}
            />
          </BodyGrid>
        </ProvideBlockSorting>
      </ProvideBlockMoves>
    </ProvideHeldText>
  );
}
