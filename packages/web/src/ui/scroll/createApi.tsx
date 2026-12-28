import { createStore } from "solid-js";

/**
 * Sent to the viewport when the user scrolls it from outside, such as by the track, so that an animated scroll of it
 * gives way.
 */
export const scrollTakeoverEvent = "scrolltakeover";

/** Keeps the thumb grabbable over a long content. */
const minThumbHeight = 16;

export const createApi = () => {
  const [state, setState] = createStore({ scrollTop: 0, scrollHeight: 0, clientHeight: 0, trackHeight: 0 });
  let viewport: HTMLElement | undefined;

  const measure = () => {
    if (!viewport) return;
    const { scrollTop, scrollHeight, clientHeight } = viewport;
    setState((s) => {
      s.scrollTop = scrollTop;
      s.scrollHeight = scrollHeight;
      s.clientHeight = clientHeight;
    });
  };
  const scrollable = () => Math.max(state.scrollHeight - state.clientHeight, 0);

  /** `travel` is how far the thumb moves along the track. */
  const thumb = () => {
    const track = state.trackHeight;
    const height = Math.min(track, Math.max(minThumbHeight, state.scrollHeight > 0 ? (state.clientHeight / state.scrollHeight) * track : track));
    const top = scrollable() > 0 ? (state.scrollTop / scrollable()) * (track - height) : 0;
    return { top, height, travel: Math.max(track - height, 1) };
  };

  /** Has an animated scroll of the viewport give way to the user's. */
  const takeover = () => viewport?.dispatchEvent(new Event(scrollTakeoverEvent));

  /** `startTop` is where the scroll was as the pointer went down. */
  const drag = (e: PointerEvent, startTop: number) => {
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const move = (event: PointerEvent) => {
      if (viewport) viewport.scrollTop = startTop + ((event.clientY - startY) / thumb().travel) * scrollable();
    };
    const end = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  };

  return {
    state,
    scrollable,
    thumb,
    measure,

    /** Returns the function that stops watching the viewport and its content. */
    attachViewport: (element: HTMLElement) => {
      viewport = element;
      const resize = new ResizeObserver(measure);
      const observeAll = () => {
        resize.disconnect();
        resize.observe(element);
        for (const child of element.children) resize.observe(child);
      };
      // A content replaced (e.g. a placeholder by the items) is watched in its place.
      const mutation = new MutationObserver(() => {
        observeAll();
        measure();
      });
      mutation.observe(element, { childList: true });
      observeAll();
      measure();
      return () => {
        resize.disconnect();
        mutation.disconnect();
        if (viewport === element) viewport = undefined;
      };
    },
    setTrackHeight: (height: number) => setState((s) => { s.trackHeight = height; }),

    /** The thumb's center moves to the press at once, unless the thumb itself is pressed, and drags on from there. */
    pressTrack: (e: PointerEvent) => {
      if (!viewport || e.button !== 0) return;
      e.preventDefault();
      takeover();
      const onThumb = (e.target as HTMLElement).closest("[data-scroll-thumb]") != null;
      if (!onThumb) {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const ratio = (e.clientY - rect.top - thumb().height / 2) / thumb().travel;
        viewport.scrollTop = Math.min(Math.max(ratio, 0), 1) * scrollable();
      }
      drag(e, viewport.scrollTop);
    },
  };
};

export type CreateApiResult = ReturnType<typeof createApi>;
