/**
 * The grid of the outermost body, the gutter on the left and the text on the right, is shared through a subgrid at each
 * level by every body embedded in it, so that the text of a section lines up with the text around it instead of being
 * indented. The gutter is as wide as the most rails that stand side by side there.
 */
export const blockRowClass = "col-span-2 grid grid-cols-subgrid gap-y-2";

/** Of a part that may have a rail. */
export const railedClass = `${blockRowClass} relative outline-none`;

/** `data-heading` is for a heading, and `data-depth` is its `headingDepth`. */
export const textBlockClass = [
  blockRowClass,
  "data-[heading]:font-bold data-[heading]:text-lg data-[heading]:data-[depth=0]:text-2xl",
  "data-[heading]:data-[depth=1]:text-xl",
].join(" ");

/** A heading is sized by how deep its body is embedded: the body of a page, then each level of sections. */
export const headingDepth = (depth: number): number => Math.min(depth, 2);

/** In place of a section that is embedded in itself. */
export const repeatedSection = "このセクションはすでに上に表示されているため、ここには表示しません";
