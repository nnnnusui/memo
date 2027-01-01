import { createContext, createEffect, createMemo, createSignal, For, Match, onSettled, Show, Switch, useContext, type ParentProps } from "solid-js";

import type { Block, DocumentState } from "@/core/domain/model/Document";
import { Details, type BlockId, type DocumentId, type ReferentId, type TextChunkId } from "@/core/domain/id";
import { ReadOnly, useReadOnly } from "@/web/fn/context/ReadOnly";
import { Annotate } from "@/web/notes/Annotate";
import { Nesting, type BlockAt, type NestingMove } from "@/web/notes/Nesting";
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
import { BlockToolbars } from "./BlockToolbars";
import { headingDepth, repeatedSection } from "./BodyLayout";
import { InsertionHint } from "./InsertionHint";
import { BodyGrid, Railed } from "./Rails";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import { HistoryToggle } from "../history/HistoryList";
import { IconButton } from "../IconButton";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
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

/**
 * `side` goes before the name of each button, such as 直後に. `nested` is whether the body is that of a section, which
 * does not start with a section.
 */
const AddButtons = (p: { document: DocumentId; previous: BlockId | null; nested: boolean; operation: Operation; side?: string }) => {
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
      <Show when={p.previous !== null || !p.nested}>
        <RovingFocus.Item as={[StyleIconButton, IconButton, ButtonMutation]}
          value="addSection"
          icon={addSectionIcon}
          label={`${p.side ?? ""}セクションを追加`}
          onApply={() => add().section()}
        />
      </Show>
    </>
  );
};

/** For a body without a block, in which nothing can have the focus. */
const AddFirst = (p: { document: DocumentId; nested: boolean; operation: Operation }) => (
  <RovingFocus class="justify-self-start col-start-2 rounded flex gap-1"
    as={StyleFocusedGroup}
    role="toolbar"
    aria-label="最初のブロックを追加"
  >
    <AddButtons document={p.document} previous={null} nested={p.nested} operation={p.operation} />
  </RovingFocus>
);

/** A held key acts once, as what it does moves the focus to a block that it would act on again. */
const onceKey = (p: { trigger: KeyBinding["trigger"]; guide: () => string | undefined; run: () => void }): KeyBinding => ({
  trigger: p.trigger,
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
      setFresh(true);
      content.querySelector<HTMLElement>("[contenteditable=plaintext-only]")?.focus();
    });
  });
  const remove = () => {
    const active = document.activeElement;
    if (active) focusPreviousText(active);
    props.operation.send(Nesting.remove(props.session, atOf(props)));
  };
  const empty = () =>
    props.session.view({ kind: "textChunk", id: props.block.chunk }) !== undefined
    && Referents.chars(props.session, props.block.chunk).length === 0;
  /** Has a draft being typed committed, as the focus leaves it. */
  const leave = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && content?.contains(active)) active.blur();
  };
  const textElement = () => content?.querySelector<HTMLElement>("[contenteditable=plaintext-only]") ?? undefined;
  /** As `empty`, but reads the draft being typed too. */
  const emptyNow = () => {
    const text = textElement();
    return text !== undefined && DomText.readText(text) === "";
  };
  const place = () => Nesting.placeOf(props.session, atOf(props));
  const move = (by: "deeper" | "shallower" | "leave") => {
    leave();
    const from = place();
    const moved = empty() ? Nesting[by](props.session, from) : undefined;
    if (!moved) return;
    focus.ask(moved.placed.chunk);
    props.operation.send([...moved.placed.steps, Annotate.removeBlock(from.at.document, from.at.block)]);
  };
  const guideOf = (by: "deeper" | "shallower"): string | undefined => {
    const moved = Nesting[by](props.session, place());
    return moved && describeMove[moved.kind];
  };
  /** From when it is added with the focus until something is written in it. */
  const [fresh, setFresh] = createSignal(false, { ownedWrite: true });
  createEffect(() => Referents.chars(props.session, props.block.chunk).length > 0, (written) => {
    if (written) setFresh(false);
  });
  /** With the caret in it, rather than the focus in a toolbar, where the arrow keys choose an item. */
  const nestable = () => fresh() && !readOnly() && document.activeElement === textElement() && emptyNow();
  const leaves = () => !props.first && emptyNow() && Nesting.leave(props.session, place()) !== undefined;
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
    guide: () => {
      if (readOnly()) return undefined;
      return leaves() ? describeMove.leave : "直後にテキストを追加";
    },
    run: () => {
      if (leaves()) move("leave");
      else addBlock(focus, props.operation, props.document, props.block.id).text();
    },
  })];
  const addAfter = () => (
    <AddButtons document={props.document} previous={props.block.id} nested={props.section !== undefined} operation={props.operation} side="直後に" />
  );
  return (
    <BlockToolbars as={StyleTextBlock}
      keys={keys}
      data-level-key={compared.level()}
      enabled={!readOnly()}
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
          <Show when={empty() && !heading()}>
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
            <AddButtons document={props.document} previous={props.previous} nested={props.section !== undefined} operation={props.operation} side="直前に" />
          </Show>
        </>
      )}
      below={addAfter}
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
      <InsertionHint />
    </BlockToolbars>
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
        <AddButtons document={props.document} previous={props.previous} nested={props.section !== undefined} operation={props.operation} side="直前に" />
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
  const keys = [onceKey({
    trigger: "Ctrl+Enter",
    guide: () => (readOnly() ? undefined : "セクションの直後にテキストを追加"),
    run: () => addBlock(focus, props.operation, props.document, props.block.id).text(),
  })];
  const addAfter = () => (
    <AddButtons document={props.document} previous={props.block.id} nested={props.section !== undefined} operation={props.operation} side="直後に" />
  );
  return (
    <BlockToolbars class="cursor-pointer"
      keys={keys}
      as={StyleRailed}
      data-level-key={compared.level()}
      enabled
      focusable="press"
      section
      data-testid="embed-block"
      above={() => <EmbedActions {...props} history={history.has(props.block.referent)} onHistory={() => history.toggle(props.block.referent)} />}
      below={readOnly() ? undefined : addAfter}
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
                section={atOf(props)}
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
      <InsertionHint />
    </BlockToolbars>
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
              )}
            </Show>
          )}
        </For>
        <Show when={!readOnly() && blocks().length === 0 ? details.document() : undefined}>
          {(document) => (
            <AddFirst document={document()} nested={!outermost()} operation={operation} />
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
