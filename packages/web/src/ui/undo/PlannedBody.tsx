import { createMemo, For, Match, Show, Switch } from "solid-js";

import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { Placement } from "@/core/domain/editing/Placement";
import { Details, type DocumentId, type ReferentId } from "@/core/domain/id";
import { Blocks, type Block, type DocumentState } from "@/core/domain/model/Document";
import type { LinkState } from "@/core/domain/model/Link";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import type { Target } from "@/shared/core/es/runtime/Command";
import { ReadOnly } from "@/web/fn/context/ReadOnly";
import { Referents, type Views } from "@/web/notes/Referents";
import type { Direction, UndoPlan } from "@/web/notes/UndoPlan";
import type { ClientSession } from "@/web/sync/ClientSession";

import { repeatedSection } from "../document/BodyLayout";
import { BodyGrid, Railed } from "../document/Rails";
import { compare, notesOf, PastText } from "../history/PastBodyView";
import { useOperation } from "../operation";
import { StyleBlockRow } from "../style/StyleBlockRow";
import { StyleDimButton } from "../style/StyleDimButton";
import { StyleRailed } from "../style/StyleRailed";
import { useAggregates, useWatches } from "../subscription";
import { cn } from "@/web/fn/cn";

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

type PlannedProps = { session: ClientSession; referent: ReferentId; plan: UndoPlan; depth: number; ancestors: readonly ReferentId[] };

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
  const compared = createMemo(() => compare(bodyOf(props.plan.views, document(), links()), bodyOf(props.session, document(), links())));
  const ancestors = () => [...props.ancestors, props.referent];
  return (
    <BodyGrid nested={props.ancestors.length > 0}>
      <For each={compared().rows} keyed={(row) => row.block.id}>
        {(row) => (
          <>
            <Show when={notesOf(row())}>
              {(notes) => <p class="col-start-2 text-xs text-dim">{notes()}</p>}
            </Show>
            <Switch>
              <Match when={row().block.kind === "text" ? row().block as Extract<Block, { kind: "text" }> : undefined}>
                {(text) => <PastText {...props} row={row()} block={text()} operation={operation} onOpen={() => {}} />}
              </Match>
              <Match when={row().block.kind === "embed" ? row().block as Extract<Block, { kind: "embed" }> : undefined}>
                {(embed) => (
                  <StyleRailed data-testid="planned-section">
                    <Railed shown change={((change) => (change === "kept" ? undefined : change))(row().change)}>
                      <StyleBlockRow as="section"
                        aria-label={Referents.nameOfId(props.session, embed().referent) ?? "セクション"}
                      >
                        <Show when={!ancestors().includes(embed().referent)}
                          fallback={<p class="col-start-2 text-sm text-dim">{repeatedSection}</p>}
                        >
                          <PlannedBlocks {...props} referent={embed().referent} depth={props.depth + 1} ancestors={ancestors()} />
                        </Show>
                      </StyleBlockRow>
                    </Railed>
                  </StyleRailed>
                )}
              </Match>
            </Switch>
          </>
        )}
      </For>
    </BodyGrid>
  );
};

/** The body as it would be after `plan`, with what differs from the present marked, and what can be done with it. */
export const PlannedBody = (props: {
  session: ClientSession;
  referent: ReferentId;
  direction: Direction;
  plan: UndoPlan;
  /** Whether others had it do something else than the user has seen. */
  changed: boolean;
  allowed: boolean;
  onApply: () => void;
  onDrop: () => void;
}) => {
  const count = () => props.plan.operations.length;
  const told = () => {
    const what = props.direction === "back" ? "元に戻す" : "やり直す";
    return count() === 0 ? `${what}操作がなくなりました` : `${count()} 件の操作を${what}と、こうなります`;
  };
  return (
    <section class="w-full max-w-3xl mx-auto flex flex-col gap-3"
      aria-label="適用前の確認"
    >
      <div
        class={cn(
          "sticky top-0 z-10",
          "px-2 py-1 bg-base border border-link/40 rounded",
          "flex flex-wrap items-center gap-2",
          "text-sm",
        )}
        role="status"
      >
        {told()}
        <StyleDimButton class="text-xs"
          type="button"
          disabled={!props.allowed || (count() === 0 && !props.changed)}
          onClick={() => props.onApply()}
        >
          {props.changed ? "変更を確認した (Enter)" : "適用 (Enter)"}
        </StyleDimButton>
        <StyleDimButton class="text-xs"
          type="button"
          onClick={() => props.onDrop()}
        >
          やめる (Esc)
        </StyleDimButton>
        <Show when={props.changed}>
          <p class="basis-full text-xs text-accent">ほかの人の変更で、適用する内容が変わりました</p>
        </Show>
        <Show when={!props.allowed}>
          <p class="basis-full text-xs text-accent">編集する権限がなくなったため、適用できません</p>
        </Show>
      </div>
      <ReadOnly value={() => true}>
        <PlannedBlocks session={props.session} referent={props.referent} plan={props.plan} depth={0} ancestors={[]} />
      </ReadOnly>
    </section>
  );
};
