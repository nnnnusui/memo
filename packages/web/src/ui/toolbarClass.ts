/** Of a toolbar on how a block stands in its body, such as its form and what is beside it. */
export const structureToolbarClass = [
  "p-0.5 bg-base shadow-lg shadow-black/50 border border-main/30 rounded-lg",
  "flex items-center gap-0.5",
  "font-normal text-xs text-main",
].join(" ");

/**
 * Of a toolbar on content itself, such as the text selected or what a diff tells to be removed. Inverted colors and a
 * short pop-in have it noticed when it appears over the text.
 */
export const contentToolbarClass = [
  "bg-main shadow-lg shadow-black/50 rounded-lg motion-safe:animate-pop-in",
  "flex items-center gap-0.5",
  "text-[var(--color-base)]",
  "data-[side=bottom]:[--pop-in-from:-4px]",
].join(" ");

export const contentToolbarButtonClass = "p-2 focus-visible:bg-base/15 hover:bg-base/15 rounded-md text-lg/none";
