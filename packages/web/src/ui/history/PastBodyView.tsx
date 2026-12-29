import { createEffect, createMemo, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js";

import { Details, type ReferentId } from "@/core/domain/id";
import type { Block } from "@/core/domain/model/Document";
import { StyleRef } from "@/core/domain/model/Vocabulary";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import { cn } from "@/web/fn/cn";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { syncLogger } from "@/web/logger";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { bodyClass, headingDepth, sectionClass, textBlockClass } from "../document/BodyLayout";
import { noStatus, textBoxClass, TextRuns } from "../editable/TextRuns";
import { ReferentTip } from "../ReferentTip";
import { useAggregate } from "../subscription";
import { useTextMarks } from "../useTextMarks";
import { momentOf } from "./describeEntry";
import { historyButtonClass, RequestNote, type RequestStatus } from "./RequestNote";

type PastProps = {
  session: ClientSession;
  referent: ReferentId;
  at: number;
  depth: number;
  ancestors: readonly ReferentId[];
  onOpen: (referent: ReferentId) => void;
};

/** With the annotations of the present, on the characters that show in both. */
const PastText = (props: PastProps & { body: PastBody; block: Extract<Block, { kind: "text" }> }) => {
  const state = () => props.body.chunks[props.block.chunk];
  const chars = createMemo((): readonly VisibleChar[] => {
    const { body } = props;
    const chunk = state();
    return chunk ? VisibleText.of(chunk.placement, (piece) => body.pieces[piece]) : [];
  });
  const marks = useTextMarks(props.session, () => props.block.chunk, chars);
  return (
    <div class={textBlockClass}
      data-heading={StyleRef.is(props.block.style, "heading") ? "" : undefined}
      data-depth={headingDepth(props.depth)}
      data-testid="past-text"
    >
      <Show when={state()} fallback={<p class="col-start-2 text-sm text-dim">このテキストは表示できません</p>}>
        {(chunk) => (
          <div class={cn("col-start-2", textBoxClass)}>
            <TextRuns
              shown={{ chars: chars(), marks: marks(), status: noStatus, lineStyles: chunk().lineStyles }}
              tip={(own) => <ReferentTip session={props.session} chunk={props.block.chunk} marks={own()} onOpen={props.onOpen} />}
            />
          </div>
        )}
      </Show>
    </div>
  );
};

/** By its name of the present, as its changes are in a history of its own. */
const MaskedSection = (props: { session: ClientSession; referent: ReferentId }) => {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  useAggregate(() => ({ kind: "referent", id: props.referent }));
  const name = createMemo(() => (changeCount(), Referents.nameOfId(props.session, props.referent)) ?? "セクション");
  return (
    <section class={sectionClass}
      aria-label={name()}
      data-testid="masked-section"
    >
      <div class="col-start-2 p-2 bg-dim/10 rounded text-sm">
        <p class="truncate">{name()}</p>
        <p class="text-xs text-dim">セクションの内容は、この履歴に含まれません</p>
      </div>
    </section>
  );
};

/** The body shown before stays, faded, until that of another time is read. */
const PastBlocks = (props: PastProps) => {
  const [read, setRead] = createSignal<{ status: RequestStatus; body?: PastBody | undefined }>({ status: "loading" });
  let asked = 0;
  onCleanup(() => {
    asked = -1;
  });

  const request = () => ({ document: Details.of(props.referent), at: props.at });
  const load = async (wanted: ReturnType<typeof request>) => {
    const own = ++asked;
    setRead(({ body }) => ({ status: "loading", body }));
    try {
      const body = await props.session.pastBody(wanted);
      if (own === asked) setRead({ status: body ? "read" : "unreadable", body });
    } catch (error) {
      if (own !== asked) return;
      syncLogger.warn("The past body could not be read: {error}", { error });
      setRead({ status: "failed" });
    }
  };
  createEffect(request, (wanted) => void load(wanted));

  return (
    <div class={cn(bodyClass, "aria-busy:opacity-60")}
      data-nested={props.ancestors.length === 0 ? undefined : ""}
      aria-busy={read().status === "loading" ? "true" : undefined}
    >
      <RequestNote class="col-start-2"
        status={read().status}
        what="この時点の本文"
        onRetry={() => void load(request())}
      />
      <Show when={read().body}>
        {(body) => (
          <For each={body().blocks}
            keyed={(block) => block.id}
            fallback={<p class="col-start-2 text-sm text-dim">この時点では本文はまだありません</p>}
          >
            {(block) => (
              <Switch>
                <Match when={block().kind === "text" ? block() as Extract<Block, { kind: "text" }> : undefined}>
                  {(text) => <PastText {...props} body={body()} block={text()} />}
                </Match>
                <Match when={block().kind === "embed" ? block() as Extract<Block, { kind: "embed" }> : undefined}>
                  {(embed) => <MaskedSection session={props.session} referent={embed().referent} />}
                </Match>
              </Switch>
            )}
          </For>
        )}
      </Show>
    </div>
  );
};

/** `onLeave` is for showing the present again. */
export const PastBodyView = (props: PastProps & { onLeave: () => void }) => (
  <>
    <p class="col-start-2 px-2 py-1 bg-link/10 rounded flex flex-wrap items-center gap-2 font-normal text-sm"
      role="status"
    >
      {momentOf(new Date(props.at))} 時点の本文
      <button class={historyButtonClass}
        type="button"
        onClick={() => props.onLeave()}
      >
        最新に戻る
      </button>
    </p>
    <PastBlocks {...props} />
  </>
);
