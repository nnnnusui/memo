import { createEffect, createMemo, createSignal, For, Show } from "solid-js";

import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { Placement } from "@/core/domain/editing/Placement";
import { Details, type DocumentId, type ReferentId } from "@/core/domain/id";
import { Blocks, type Block, type DocumentState } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import type { Target } from "@/shared/core/es/runtime/Command";
import { ReadOnly } from "@/web/fn/context/ReadOnly";
import { Referents, type Views } from "@/web/notes/Referents";
import type { Direction, UndoOperation, UndoPlan } from "@/web/notes/UndoPlan";
import type { ClientSession } from "@/web/sync/ClientSession";

import { absenceOf, compare, hasInterim, noBody, railOf } from "../diff/BodyDiff";
import { DiffRows, diffBlockAttribute } from "../diff/DiffRows";
import { repeatedSection } from "../document/BodyLayout";
import { BodyGrid, Railed } from "../document/Rails";
import { describeOperation } from "../describeOperation";
import { drawn } from "../keyGuide/triggers";
import { useOperation } from "../operation";
import { StyleBodyBar } from "../style/StyleBodyBar";
import { StyleBlockRow } from "../style/StyleBlockRow";
import { StyleDimButton } from "../style/StyleDimButton";
import { StyleKey } from "../style/StyleKey";
import { StyleRailed } from "../style/StyleRailed";
import { useAggregates, useWatches } from "../subscription";
import { NextHint, undoKeys, type End, type Ends } from "./NextHint";
import { applyGuide } from "./UndoContext";

const blocksIn = (views: Views, document: DocumentId): readonly Block[] =>
  (views.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks ?? [];

/** What `views` has of a body. `links` are those that may be on its text. */
const bodyOf = (views: Views, document: DocumentId, links: readonly string[]): PastBody => {
  const blocks = blocksIn(views, document);
  const chunks = Blocks.chunksOf(blocks).flatMap((id) => {
    const state = views.view({ kind: "textChunk", id }) as TextChunkState | undefined;
    return state ? [[id, state] as const] : [];
  });
  return {
    blocks,
    chunks: Object.fromEntries(chunks),
    pieces: Object.fromEntries(chunks.flatMap(([, { placement }]) => Placement.visibleSpans(placement).flatMap(({ piece }) => {
      const text = views.pieceText(piece);
      return text === undefined ? [] : [[piece, text] as const];
    }))),
    links: links.flatMap((id) => {
      const link = views.view({ kind: "link", id }) as LinkState | undefined;
      return link && !link.deleted ? [link] : [];
    }),
  };
};

type PlannedProps = { session: ClientSession; referent: ReferentId; plan: UndoPlan; depth: number; ancestors: readonly ReferentId[];
  /** When the section that it is the body of is not in the one around it. */
  absent?: ReturnType<typeof absenceOf> | undefined;
  /** Told of a body with an interim change in it. Returns the release. */
  onInterim: () => () => void;
};

/** As an entry of the history is shown, but with its sections open, as all that would change is to be seen. */
const PlannedBlocks = (props: PlannedProps) => {
  const operation = useOperation(props.session);
  const document = () => Details.of(props.referent);
  const chunks = createMemo(() => [...new Set([props.session, props.plan.views].flatMap((views) => Blocks.chunksOf(blocksIn(views, document()))))]);
  const answered = useWatches(() => chunks().map((chunk) => ({ kind: "linksOfChunk", chunk })));
  // An answer leaves out what is deleted, which the plan may restore.
  const links = createMemo(() => [...new Set([
    ...answered(),
    ...props.plan.operations.flatMap(({ steps }) => steps.flatMap(({ target }) => (target.kind === "link" ? [target.id] : []))),
  ])]);
  useAggregates(() => [
    { kind: "document", id: document() },
    ...chunks().map((id): Target => ({ kind: "textChunk", id })),
    ...links().map((id): Target => ({ kind: "link", id })),
  ]);
  const present = createMemo(() => bodyOf(props.session, document(), links()));
  const known = () => {
    const { view, answer } = props.session;
    const own = Blocks.chunksOf(blocksIn(props.session, document()));
    return view({ kind: "document", id: document() }) !== undefined
      && own.every((id) => view({ kind: "textChunk", id }) !== undefined
        && answer({ kind: "linksOfChunk", chunk: id })?.every((link) => view({ kind: "link", id: link }) !== undefined));
  };
  /** As the plan was opened, or as soon as all of it was known after that. */
  const since = createMemo((held: PastBody | undefined) => held ?? (known() ? present() : undefined));
  const compared = createMemo(() => {
    const { absent } = props;
    const after = absent?.after ? noBody : bodyOf(props.plan.views, document(), links());
    // Gone by an interim change, it still shows, as it was.
    if (absent?.before && absent.after) return compare(after, noBody, since() ?? present());
    return compare(after, absent?.before ? noBody : present(), absent?.since ? noBody : since());
  });
  createEffect(() => compared().rows.some(hasInterim), (interim) => (interim ? props.onInterim() : undefined));
  const ancestors = () => [...props.ancestors, props.referent];
  return (
    <BodyGrid nested={props.ancestors.length > 0}>
      <DiffRows session={props.session}
        referent={props.referent}
        depth={props.depth}
        operation={operation}
        rows={compared().rows}
        section={(row, embed) => (
          <StyleRailed data-testid="planned-section"
            {...{ [diffBlockAttribute]: embed().id }}
          >
            <Railed shown change={railOf(row())}>
              <StyleBlockRow as="section"
                aria-label={Referents.nameOfId(props.session, embed().referent) ?? "セクション"}
              >
                <Show when={!ancestors().includes(embed().referent)}
                  fallback={<p class="col-start-2 text-sm text-dim">{repeatedSection}</p>}
                >
                  <PlannedBlocks {...props} absent={absenceOf(row())} referent={embed().referent} depth={props.depth + 1} ancestors={ancestors()} />
                </Show>
              </StyleBlockRow>
            </Railed>
          </StyleRailed>
        )}
        onOpen={() => {}}
      />
    </BodyGrid>
  );
};

/** The body as it would be after the open plan, with what differs from the present marked, and what can be done with it. */
export const PlannedBody = (props: {
  session: ClientSession;
  referent: ReferentId;
  depth: number;
  direction: Direction;
  plan: UndoPlan;
  ends: Ends;
  allowed: boolean;
  onApply: () => void;
  onDrop: () => void;
}) => {
  const [missing, setMissing] = createSignal<readonly End[]>([], { ownedWrite: true });
  const [interims, setInterims] = createSignal(0, { ownedWrite: true });
  const onInterim = () => {
    setInterims((bodies) => bodies + 1);
    return () => setInterims((bodies) => bodies - 1);
  };
  const count = () => props.plan.operations.length;
  const describe = ({ steps, before }: UndoOperation) => {
    const [step] = steps;
    if (!step) return "";
    const link = step.target.kind === "link" ? before.view(step.target) as LinkState | undefined : undefined;
    return describeOperation({ target: step.target, command: step }, link);
  };
  const told = () => {
    const what = props.direction === "back" ? "取り消す" : "復元する";
    return count() === 0 ? `${what}操作がなくなりました` : `${count()} 件の操作を${what}`;
  };
  return (
    <section class="w-full max-w-3xl mx-auto flex flex-col gap-3"
      aria-label="適用前の確認"
    >
      <StyleBodyBar role="status">
        {told()}
        <StyleDimButton class="disabled:opacity-40 flex items-center gap-1.5 text-xs"
          type="button"
          disabled={!props.allowed || count() === 0}
          onClick={() => props.onApply()}
        >
          <StyleKey>Enter</StyleKey>{" "}{applyGuide(props.direction, count())}
        </StyleDimButton>
        <StyleDimButton class="flex items-center gap-1.5 text-xs"
          type="button"
          onClick={() => props.onDrop()}
        >
          <StyleKey>Esc</StyleKey>{" "}やめる
        </StyleDimButton>
        <Show when={interims() > 0}>
          <p class="basis-full text-xs text-interim">確認中に入ったほかの変更があります</p>
        </Show>
        <For each={missing()}>
          {(end) => (
            <Show when={props.ends[end]}>
              {(operation) => (
                <p class="basis-full flex items-center gap-1.5 text-xs text-dim">
                  <Show when={end === "further"}><StyleKey>{drawn(undoKeys[props.direction])}</StyleKey>{" "}</Show>
                  本文の外: {describe(operation())}
                </p>
              )}
            </Show>
          )}
        </For>
        <Show when={!props.allowed}>
          <p class="basis-full text-xs text-accent">編集する権限がなくなったため、適用できません</p>
        </Show>
      </StyleBodyBar>
      <ReadOnly value={() => true}>
        <NextHint direction={props.direction} ends={props.ends} onMissing={setMissing}>
          <PlannedBlocks session={props.session} referent={props.referent} plan={props.plan} depth={props.depth} ancestors={[]} onInterim={onInterim} />
        </NextHint>
      </ReadOnly>
    </section>
  );
};
