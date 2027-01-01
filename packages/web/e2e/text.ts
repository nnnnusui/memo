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

/** The toolbars of the text or of the section in focus, without those of a section that is not the nearest. */
export const toolbarsOf = (page: Page, of: "ブロック" | "セクション") => {
  const group = page.locator(`[data-popover][aria-label=${of}の操作]:not([data-outer])`);
  return { group, above: group.getByRole("toolbar", { name: `${of}の操作` }), below: group.getByRole("toolbar", { name: "直後に追加" }) };
};

/** At its line, as the grips of the texts beside it reach over the rest of it. */
export const pressRail = (rail: Locator) => rail.click({ position: { x: 2, y: 12 } });

/** After the last block of the outermost body in `within`. */
export const addAtEnd = async (page: Page, within: Locator, what: "テキスト" | "セクション") => {
  const last = within.locator("[data-body-root] > :is([data-testid=text-block], [data-testid=embed-block])").last();
  const section = await last.getAttribute("data-testid") === "embed-block";
  // A section is pressed at its rail, as pressing its text would focus the text.
  if (section) await last.click({ position: { x: 3, y: 3 } });
  else await last.getByTestId("editable-text").click();
  await toolbarsOf(page, section ? "セクション" : "ブロック").below.getByRole("button", { name: `直後に${what}を追加` }).click();
};
