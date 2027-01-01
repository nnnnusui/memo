import { createEffect, createMemo, createSignal, Match, onCleanup, Show, Switch } from "solid-js";

import { Details, type ReferentId } from "@/core/domain/id";
import type { PastBody } from "@/core/domain/readModel/PastBody";
import { syncLogger } from "@/web/logger";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";
import type { RequestStatus } from "@/web/sync/HistoryFeed";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";

import { Button } from "../Button";
import { compare, compareWithPresent, noBody, noPresent, presentOf, type Row } from "../diff/BodyDiff";
import { DiffRows, PastBlock } from "../diff/DiffRows";
import { repeatedSection } from "../document/BodyLayout";
import { BodyGrid } from "../document/Rails";
import { hideIcon } from "../icon/names";
import { IconButton } from "../IconButton";
import { OperationNote, useOperation, type Operation } from "../operation";
import { StyleBlockRow } from "../style/StyleBlockRow";
import { StyleRailed } from "../style/StyleRailed";
import { useAggregate } from "../subscription";
import { useComparison } from "./Comparison";
import { useHistoryScope, type ChosenEntry } from "./HistoryScope";
import { RequestNote } from "./RequestNote";

type PastProps = {
  session: ClientSession;
  referent: ReferentId;
  entry: ChosenEntry;
  depth: number;
  ancestors: readonly ReferentId[];
  /** How the section that it is the body of changed as a whole, which marks all in it. */
  whole?: "added" | "removed" | undefined;
  onOpen: (referent: ReferentId) => void;
};

/**
 * Masked, by its name of the present, until its history is in the list too. `referent` is the section, and `parent` the
 * one whose body it is in.
 */
const PastSection = (props: PastProps & { row: Row; operation: Operation; parent: ReferentId }) => {
  const history = useHistoryScope();
  useAggregate(() => ({ kind: "referent", id: props.referent }));
  const name = createMemo(() => Referents.nameOfId(props.session, props.referent) ?? "セクション");
  const toggle = () => history.toggle(props.referent);
  return (
    <PastBlock as={StyleRailed}
      part={{ ...props, referent: props.parent }}
      data-testid="past-section"
    >
      <StyleBlockRow as="section"
        aria-label={name()}
      >
        <Switch>
          <Match when={props.ancestors.includes(props.referent)}>
            <p class="col-start-2 text-sm text-dim">{repeatedSection}</p>
          </Match>
          <Match when={history.has(props.referent)}>
            <StyleBlockRow>
              <IconButton class="justify-self-end col-start-2"
                as={[StyleIconButton, Button]}
                icon={hideIcon}
                label="セクションを隠す"
                aria-expanded="true"
                onApply={toggle}
              />
              <PastBodyView {...props} depth={props.depth + 1} whole={((change) => (change === "kept" ? undefined : change))(props.row.change)} />
            </StyleBlockRow>
          </Match>
          <Match when={true}>
            <button class="col-start-2 min-w-0 p-2 bg-dim/10 hover:bg-dim/20 rounded text-left text-sm"
              type="button"
              aria-expanded="false"
              onClick={toggle}
            >
              <span class="block truncate">{name()}</span>
              <span class="block text-xs text-dim">押すと、この時点の内容と履歴を表示します</span>
            </button>
          </Match>
        </Switch>
      </StyleBlockRow>
    </PastBlock>
  );
};

type Read = { status: RequestStatus; after?: PastBody | undefined; before?: PastBody | undefined };

/** The body shown before stays, faded, until that of another time is read. */
export const PastBodyView = (props: PastProps) => {
  const [read, setRead] = createSignal<Read>({ status: "loading" });
  let asked = 0;
  onCleanup(() => {
    asked = -1;
  });

  const operation = useOperation(props.session);
  const comparison = useComparison();
  const history = useHistoryScope();
  useAggregate(() => ({ kind: "document", id: Details.of(props.referent) }));

  const request = () => ({
    document: Details.of(props.referent),
    at: props.entry.ended,
    since: !comparison && props.entry.referent === props.referent && history.marked() ? props.entry.began : undefined,
  });
  const load = async ({ document, at, since }: ReturnType<typeof request>) => {
    const own = ++asked;
    setRead((shown) => ({ ...shown, status: "loading" }));
    try {
      const [after, before] = await Promise.all([
        props.session.pastBody({ document, at }),
        since === undefined ? undefined : props.session.pastBody({ document, at: since - 1 }),
      ]);
      const readable = after && (since === undefined || before);
      if (own === asked) setRead(readable ? { status: "read", after, before } : { status: "unreadable" });
    } catch (error) {
      if (own !== asked) return;
      syncLogger.warn("The past body could not be read: {error}", { error });
      setRead({ status: "failed" });
    }
  };
  createEffect(request, (wanted) => void load(wanted));
  const compared = createMemo(() => {
    const { after, before } = read();
    if (!after) return undefined;
    if (!comparison) {
      if (props.whole === undefined) return compare(after, before);
      return props.whole === "added" ? compare(after, noBody) : compare(noBody, after);
    }
    const present = props.whole === "removed" ? noPresent(props.session) : presentOf(props.session, Details.of(props.referent));
    return present ? compareWithPresent(after, present, history.marked()) : compare(after, undefined);
  });
  const shown = createMemo(() => read().after);
  createEffect(
    () => ({ document: Details.of(props.referent), body: shown() }),
    ({ document, body }) => (body ? comparison?.keep(document, body) : undefined),
  );

  return (
    <BodyGrid class="aria-busy:opacity-60"
      nested={props.ancestors.length > 0}
      aria-busy={read().status === "loading" ? "true" : undefined}
    >
      <RequestNote class="col-start-2"
        status={read().status}
        what="この時点の本文"
        onRetry={() => void load(request())}
      />
      <Show when={compared()}>
        {(body) => (
          <>
            <Show when={body().same || body().reordered}>
              <p class="col-start-2 text-sm text-dim">{body().same ? "この編集の前後で本文に違いはありません" : "ブロックの順序を変更"}</p>
            </Show>
            <DiffRows session={props.session}
              referent={props.referent}
              depth={props.depth}
              operation={operation}
              rows={body().rows}
              fallback={<p class="col-start-2 text-sm text-dim">この時点では本文はまだありません</p>}
              section={(row, embed) => (
                <PastSection {...props}
                  row={row()}
                  operation={operation}
                  parent={props.referent}
                  referent={embed().referent}
                  ancestors={[...props.ancestors, props.referent]}
                />
              )}
              onOpen={props.onOpen}
            />
            <OperationNote class="col-start-2"
              session={props.session}
              operation={operation}
            />
          </>
        )}
      </Show>
    </BodyGrid>
  );
};
