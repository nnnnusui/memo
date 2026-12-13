import { createMemo, For, Show } from "solid-js";

import type { EntityState } from "@/domain/entity/Entity";
import { EntityId, LinkId, PieceId, type SectionId } from "@/domain/id";
import type { LinkState } from "@/domain/link/Link";
import type { SectionState } from "@/domain/section/Section";
import { createRevision } from "@/web/fn/createRevision";
import type { Workspace } from "@/web/sync/Workspace";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { AnnotatedText, type TextMark } from "./AnnotatedText";
import { SectionEditor } from "./SectionEditor";

const latencies = [0, 300, 1500];

/** One client: its connection controls, the editor and the annotated text of one section, and its terms. */
export function ClientPane(props: { workspace: Workspace; section: SectionId }) {
  const revision = createRevision((listener) => props.workspace.subscribe(listener));
  const sectionTarget = () => ({ kind: "section", id: props.section });

  const chars = createMemo((): VisibleChar[] => {
    revision();
    const state = props.workspace.view(sectionTarget()) as SectionState | undefined;
    return state ? VisibleText.of(state.placement, (id) => props.workspace.pieceText(id)) : [];
  });

  const links = createMemo(() => {
    revision();
    return props.workspace.ids("link")
      .map((id) => props.workspace.view({ kind: "link", id }) as LinkState | undefined)
      .filter((link): link is LinkState => link !== undefined && !link.deleted);
  });

  const entityLabel = (id: string): string => {
    const entity = props.workspace.view({ kind: "entity", id }) as EntityState | undefined;
    return entity && !entity.deleted ? entity.label : "(missing)";
  };

  const marks = createMemo((): TextMark[] => {
    revision();
    return links().flatMap((link) => {
      if (link.source.kind !== "text" || link.target.kind !== "entity") return [];
      return [{
        id: link.id,
        start: VisibleText.indexOf(chars(), link.source.start),
        end: VisibleText.indexOf(chars(), link.source.end),
        label: entityLabel(link.target.id),
      }];
    });
  });

  const terms = createMemo(() => {
    revision();
    return props.workspace.ids("entity")
      .map((id) => props.workspace.view({ kind: "entity", id }) as EntityState | undefined)
      .filter((entity): entity is EntityState => entity !== undefined && !entity.deleted);
  });

  const status = createMemo(() => {
    revision();
    return {
      online: props.workspace.online(),
      latency: props.workspace.latency(),
      pending: props.workspace.pendingCount(),
      rejections: props.workspace.rejections().length,
    };
  });

  const edit = (base: readonly VisibleChar[], next: string) => {
    for (const command of VisibleText.diff(base, next, PieceId.generate)) {
      props.workspace.submit(sectionTarget(), command.kind, command.payload);
    }
  };

  const link = (from: VisibleChar, to: VisibleChar) => {
    const label = chars().slice(VisibleText.indexOf(chars(), from.ref), VisibleText.indexOf(chars(), to.ref) + 1)
      .map((char) => char.text).join("");
    const entity = EntityId.generate();
    const id = LinkId.generate();
    props.workspace.submit({ kind: "entity", id: entity }, "create", { id: entity, kind: "term", label });
    props.workspace.submit({ kind: "link", id }, "create", {
      id,
      kind: "refersTo",
      source: { kind: "text", start: from.ref, end: to.ref },
      target: { kind: "entity", id: entity },
    });
  };

  return (
    <section class="flex min-w-0 flex-1 flex-col gap-3 rounded-lg bg-panel p-4">
      <header class="flex flex-wrap items-center gap-3">
        <h2 class="text-lg font-bold">Client {props.workspace.name}</h2>
        <button
          type="button"
          class={[
            "rounded px-2 py-0.5 text-sm",
            status().online ? "bg-link/20 text-link" : "bg-accent/20 text-accent",
          ]}
          onClick={() => props.workspace.setOnline(!props.workspace.online())}
        >
          {status().online ? "online" : "offline"}
        </button>
        <label class="flex items-center gap-1 text-sm text-dim">
          latency
          <select
            class="rounded border border-dim/40 bg-base px-1"
            onChange={(event) => props.workspace.setLatency(Number(event.currentTarget.value))}
          >
            <For each={latencies}>
              {(ms) => <option value={ms} selected={ms === status().latency}>{ms} ms</option>}
            </For>
          </select>
        </label>
        <span class="ml-auto text-sm text-dim">
          pending {status().pending}
          <Show when={status().rejections > 0}> / rejected {status().rejections}</Show>
        </span>
      </header>

      <SectionEditor chars={chars()} onEdit={edit} onLink={link} />
      <AnnotatedText chars={chars()} marks={marks()} />

      <div>
        <h3 class="mb-1 text-sm font-bold text-dim">Terms</h3>
        <ul class="flex flex-wrap gap-2 text-sm">
          <For each={terms()} fallback={<li class="text-dim">none</li>}>
            {(entity) => <li class="rounded bg-link/15 px-2 py-0.5 text-link">{entity.label}</li>}
          </For>
        </ul>
      </div>
    </section>
  );
}
