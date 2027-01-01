import { onCleanup, onSettled, type ParentProps } from "solid-js";

import type { TextChunkState } from "@/core/domain/editing/TextChunk";
import { type BlockId, PieceId, type TextChunkId } from "@/core/domain/id";
import type { DocumentState } from "@/core/domain/model/Document";
import { startLocalServer } from "@/server/LocalServer";
import { Actor } from "@/shared/core/es/Actor";
import { Annotate } from "@/web/notes/Annotate";
import { connectClient, type ClientSession } from "@/web/sync/ClientSession";
import { followSession } from "@/web/sync/followSession";
import { seedNote } from "@/web/sync/seed";
import { VisibleText } from "@/web/text/VisibleText";

import { EditMode } from "../EditScope";
import { createHistoryScope, HistoryScopeContext } from "../history/HistoryScope";
import { RelationFocusProvider } from "../relation/RelationFocus";
import { mayWrite, useRole } from "../role";
import { useRejectionToasts } from "../toast/RejectionToasts";
import { useFlows } from "./UndoContext";

export const [me, other] = ["自分", "相手"] as const;

export const charsOf = (session: ClientSession, chunk: TextChunkId) => {
  const state = session.view({ kind: "textChunk", id: chunk }) as TextChunkState | undefined;
  return state ? VisibleText.of(state.placement, session.pieceText) : [];
};

/** What the user is taken to have done: a sentence, a topic on it, and a block with a text. */
export type Done = { sentence: TextChunkId; topicDetails: TextChunkId; added: BlockId };

/** A memo of the other user, on a server in the page. */
export const openMemo = async () => {
  const server = startLocalServer();
  const seeded = seedNote(server, other, { [me]: "editor" });
  await seeded.stored;
  const connect = (name: string) => followSession(connectClient(server, Actor.user(name)));
  const sessions = { mine: connect(me), theirs: connect(other) };
  return {
    ...seeded,
    ...sessions,
    close: () => {
      for (const session of Object.values(sessions)) session.disconnect();
      server.stop();
    },
  };
};

export type Memo = Awaited<ReturnType<typeof openMemo>>;

/** Goes on the undo stack around, as what the user does there. */
export const Doing = (props: { memo: Memo; onDone: (done: Done) => void }) => {
  const { mine, document, workspace } = props.memo;
  const flows = useFlows(mine);
  const release = mine.retain({ kind: "document", id: document });
  onCleanup(release);
  onSettled(() => {
    // Acting tells the listener below again.
    let begun = false;
    const act = () => {
      if (begun) return true;
      const last = (mine.view({ kind: "document", id: document }) as DocumentState | undefined)?.blocks.at(-1);
      if (!last) return false;
      begun = true;
      const write = (chunk: TextChunkId, text: string) =>
        flows.submitFlow([{ target: { kind: "textChunk", id: chunk }, kind: "writeText", payload: { piece: { id: PieceId.generate(), text }, after: null } }]);
      const first = Annotate.newTextBlock(document, last.id);
      mine.submitFlow(first.steps);
      write(first.chunk, "リンゴは木に実る果物。");
      const chars = charsOf(mine, first.chunk);
      const topic = Annotate.toNewTopic({ chunk: first.chunk, start: chars[0]!.ref, end: chars[2]!.ref, text: "リンゴ" }, workspace);
      flows.submitFlow(topic);
      const second = Annotate.newTextBlock(document, first.block);
      flows.submitFlow(second.steps);
      write(second.chunk, "赤いものも青いものもある。");
      props.onDone({
        sentence: first.chunk,
        topicDetails: topic.find(({ target }) => target.kind === "textChunk")!.target.id as TextChunkId,
        added: second.block,
      });
      return true;
    };
    if (act()) return;
    const stop = mine.subscribe(() => {
      if (act()) stop();
    });
    return stop;
  });
  return null;
};

export const Pane = (props: ParentProps<{ session: ClientSession; memo: Memo; label: string }>) => {
  useRejectionToasts(() => props.session);
  const role = useRole(() => props.session, () => [props.memo.memo, props.memo.workspace]);
  return (
    <RelationFocusProvider>
      <HistoryScopeContext value={createHistoryScope(() => props.memo.memo)}>
        <EditMode label={props.label} writable={mayWrite(role())} initial>
          <section class="min-w-0 p-4 border border-dim/40 rounded flex flex-col gap-3"
            aria-label={props.label}
          >
            <h2 class="font-bold text-sm text-dim">{props.label}（{role() ?? "権限なし"}）</h2>
            {props.children}
          </section>
        </EditMode>
      </HistoryScopeContext>
    </RelationFocusProvider>
  );
};
