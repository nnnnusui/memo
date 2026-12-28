import { expect, type Locator, type Page } from "@playwright/test";

/** As the model has it, without the placeholder `<br>` and what is shown only for the status of an edit. */
export const textOf = (editor: Locator) =>
  editor.evaluate((element) => {
    const copy = element.cloneNode(true) as HTMLElement;
    for (const statusOnly of copy.querySelectorAll("[data-status-only]")) statusOnly.remove();
    return copy.textContent ?? "";
  });

export const expectText = (editor: Locator, pattern: RegExp) => expect.poll(() => textOf(editor)).toMatch(pattern);

/** By UTF-16 indices of the text. */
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

export const selectText = async (editor: Locator, text: string) => {
  await expect.poll(() => textOf(editor)).toContain(text);
  const start = (await textOf(editor)).indexOf(text);
  await select(editor, start, start + text.length);
};

export const menuOf = (page: Page) => page.getByRole("toolbar", { name: "選択範囲の操作" });

export const annotate = async (page: Page, editor: Locator, text: string) => {
  await selectText(editor, text);
  await menuOf(page).getByRole("button", { name: "注釈を付ける" }).click();
};
