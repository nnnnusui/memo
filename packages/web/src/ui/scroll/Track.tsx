import { createSignal, omit, ParentProps, Show } from "solid-js";

import { Polymorphic, PolymorphicAs, PolymorphicProps } from "@/web/ui/render/Polymorphic";
import { cn } from "@/web/fn/cn";
import { createElementSize } from "@/web/fn/createElementSize";
import { useScrollContext } from "./context";

/**
 * The scrollbar's track, drawn while the viewport can scroll: a press moves the thumb there at once,
 * and drags on. Positioned by its `class`, e.g. along the viewport's side.
 */
export const TrackFactory = () => <const As extends PolymorphicAs = "div">(p: PolymorphicProps<As, ParentProps<{ class?: string }>>) => {
  const api = useScrollContext();
  const wrappedProps = omit(p, "as", "class");
  // A signal, so that the size is watched once the track is drawn.
  const [track, setTrack] = createSignal<HTMLElement>();
  createElementSize(track, { setSize: ({ height }) => api.setTrackHeight(height) });

  return (
    <Show when={api.scrollable() > 0}>
      <Polymorphic {...wrappedProps as PolymorphicProps<"div", ParentProps>}
        as={p.as ?? "div"}
        ref={(element: HTMLElement) => setTrack(() => element)}
        class={cn("touch-none cursor-pointer relative", p.class)}
        onPointerDown={api.pressTrack}
      />
    </Show>
  );
};
