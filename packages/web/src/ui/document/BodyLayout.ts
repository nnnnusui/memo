/** A heading is sized by how deep its body is embedded: the body of a page, then each level of sections. */
export const headingDepth = (depth: number): number => Math.min(depth, 2);

/** In place of a section that is embedded in itself. */
export const repeatedSection = "このセクションはすでに上に表示されているため、ここには表示しません";
