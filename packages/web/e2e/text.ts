import { expect, type Locator, type Page } from "@playwright/test";

/** Helpers of the browser tests for reading, selecting and annotating the text of an editable view. */

/**
 * The text of an editable view, as the model has it: its text nodes, without the placeholder `<br>` and without what
 * is shown only for the status of an edit.
 */
export const textOf = (editor: Locator) =>
  editor.evaluate((element) => {
    const copy = element.cloneNode(true) as HTMLElement;
    for (const statusOnly of copy.querySelectorAll("[data-status-only]")) statusOnly.remove();
    return copy.textContent ?? "";
  });

/** Waits until the text of `editor` matches `pattern`. */
export const expectText = (editor: Locator, pattern: RegExp) => expect.poll(() => textOf(editor)).toMatch(pattern);

/** Puts the caret of `editor` at the UTF-16 index `index` of its text, or selects `index` to `end`. */
export const select = (editor: Locator, index: number, end = index) =>
  editor.evaluate((element, [start, stop]) => {
    const pointAt = (target: number) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let total = 0;
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        if (target <= total + node.length) return { node, offset: target - total };
        total += node.length;
      }
      return { node: element, offset: element.childNodes.length };
    };
    (element as HTMLElement).focus();
    const from = pointAt(start);
    const to = pointAt(stop);
    document.getSelection()!.setBaseAndExtent(from.node, from.offset, to.node, to.offset);
  }, [index, end] as const);

/** Selects the first occurrence of `text` in `editor`. */
export const selectText = async (editor: Locator, text: string) => {
  const start = (await textOf(editor)).indexOf(text);
  await select(editor, start, start + text.length);
};

/** The toolbar shown next to a selection. */
export const menuOf = (page: Page) => page.getByRole("toolbar", { name: "選択範囲の操作" });

/** Selects the first occurrence of `text` in `editor` and opens the annotate panel from the toolbar. */
export const annotate = async (page: Page, editor: Locator, text: string) => {
  await selectText(editor, text);
  await menuOf(page).getByRole("button", { name: "注釈を付ける" }).click();
};
