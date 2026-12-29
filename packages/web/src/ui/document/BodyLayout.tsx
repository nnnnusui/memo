/**
 * The grid of the outermost body, the gutter on the left and the text on the right, is shared through a subgrid at each
 * level by every body embedded in it, so that the text of a section lines up with the text around it instead of being
 * indented. The rail of a section, its left border and padding, widens the gutter rather than narrowing the text, so
 * the rails of nested sections stand side by side there and show the structure.
 */
export const blockRowClass = "col-span-2 grid grid-cols-subgrid gap-y-2";

/** `data-nested` is for an embedded body. */
export const bodyClass = "data-[nested]:col-span-2 grid grid-cols-[auto_minmax(0,1fr)] data-[nested]:grid-cols-subgrid gap-y-2";

export const sectionClass = `${blockRowClass} pl-2 border-l-2 border-dim/30`;

/** `data-heading` is for a heading, and `data-depth` is its `headingDepth`. */
export const textBlockClass = [
  blockRowClass,
  "data-[heading]:font-bold data-[heading]:text-lg data-[heading]:data-[depth=0]:text-2xl",
  "data-[heading]:data-[depth=1]:text-xl",
].join(" ");

/** A heading is sized by how deep its body is embedded: the body of a page, then each level of sections. */
export const headingDepth = (depth: number): number => Math.min(depth, 2);

/** In place of a section that is embedded in itself. */
export const RepeatedSection = () => (
  <p class="col-start-2 text-sm text-dim">このセクションはすでに上に表示されているため、ここには表示しません</p>
);
