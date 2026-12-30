export const toolbarClass = [
  "p-0.5 bg-base shadow-lg shadow-black/50 border border-main/30 rounded-lg outline-none",
  "flex items-center gap-0.5",
  "font-normal text-xs text-main",
].join(" ");

/** Inverted colors and a short pop-in have it noticed when it appears over the text. */
export const selectionToolbarClass = [
  "bg-main shadow-lg shadow-black/50 rounded-lg outline-none motion-safe:animate-pop-in",
  "flex items-center gap-0.5",
  "text-[var(--color-base)]",
  "data-[side=bottom]:[--pop-in-from:-4px]",
].join(" ");

export const selectionToolbarButtonClass = "p-2 focus-visible:bg-base/15 data-[active]:bg-base/15 hover:bg-base/15 rounded-md text-lg/none";
