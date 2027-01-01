/** In pixels, from an edge inward. */
const edge = 48;

/** In pixels a frame, at the edge. */
const fastest = 16;

/** That `element` scrolls in, up and down. */
export const scrollerOf = (element: Element): Element | undefined => {
  for (let each = element.parentElement; each; each = each.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(each).overflowY) && each.scrollHeight > each.clientHeight) return each;
  }
  return document.scrollingElement ?? undefined;
};

/** One frame of scrolling while `y` is near the upper or the lower edge. Returns whether it scrolled. */
export const scrollToward = (scroller: Element, y: number): boolean => {
  const box = scroller === document.scrollingElement
    ? { top: 0, bottom: window.innerHeight }
    : scroller.getBoundingClientRect();
  const into = y < box.top + edge ? y - (box.top + edge) : Math.max(0, y - (box.bottom - edge));
  if (into === 0) return false;
  const before = scroller.scrollTop;
  scroller.scrollTop += Math.max(-1, Math.min(1, into / edge)) * fastest;
  return scroller.scrollTop !== before;
};
