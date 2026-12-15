import { expect, test, type Locator, type Page } from "@playwright/test";

/** The pane of client `name`, and its parts. */
const pane = (page: Page, name: "A" | "B") => {
  const root = page.locator("section", { has: page.getByRole("heading", { name: `Client ${name}` }) });
  return {
    root,
    // The main section's editor comes first; the annotate panel and the detail view add more below it.
    editor: root.locator("textarea").first(),
    toggle: root.getByRole("button", { name: /^(online|offline)$/ }),
    annotateButton: root.getByRole("button", { name: "注釈を付ける" }).first(),
    panel: root.getByRole("group", { name: "注釈" }),
    view: root.getByTestId("annotated-text").first(),
    marks: root.getByTestId("annotated-text").first().locator("span[aria-expanded]"),
    detail: root.getByRole("article", { name: "概念の詳細" }),
    pending: root.getByText(/^pending \d+/),
  };
};

/** Puts the caret of `editor` at the UTF-16 index `index`, or selects `index` to `end`. */
const select = (editor: Locator, index: number, end = index) =>
  editor.evaluate((element: HTMLTextAreaElement, [start, stop]) => {
    element.focus();
    element.setSelectionRange(start, stop);
  }, [index, end] as const);

const seeded = /^Event Sourcing では/;

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(pane(page, "A").editor).toHaveValue(seeded);
  await expect(pane(page, "B").editor).toHaveValue(seeded);
});

test("an edit in one pane shows in the other", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("追記");
  await a.editor.blur();
  await expect(b.editor).toHaveValue(/追記$/);
  await expect(a.pending).toHaveText(/^pending 0/);
});

test("the caret stays after the same character when another pane's edit arrives", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  const text = await b.editor.inputValue();
  const caret = text.indexOf("コマンド");
  await select(b.editor, caret);

  await select(a.editor, 0);
  await page.keyboard.type("X");
  await a.editor.blur();
  await b.editor.focus();

  await expect(b.editor).toHaveValue(/^X/);
  const moved = await b.editor.evaluate((element: HTMLTextAreaElement) => element.selectionStart);
  expect(moved).toBe(caret + 1);
});

test("text being composed by an IME is committed only when the composition ends", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "へんかん", selectionStart: 4, selectionEnd: 4 });
  // Longer than the idle commit delay: the composition must not be committed meanwhile.
  await page.waitForTimeout(1500);
  await expect(b.editor).not.toHaveValue(/へんかん/);

  await cdp.send("Input.insertText", { text: "変換" });
  await expect(b.editor).toHaveValue(/変換$/);
  await expect(b.editor).not.toHaveValue(/へんかん/);
});

test("an offline pane converges with the other once it is back online", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await b.toggle.click();
  await expect(b.toggle).toHaveText("offline");

  await select(a.editor, 0);
  await page.keyboard.type("A:");
  await a.editor.blur();
  await b.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(":B");
  await b.editor.blur();

  await expect(a.editor).toHaveValue(/^A:/);
  await page.waitForTimeout(1000);
  await expect(b.editor).not.toHaveValue(/^A:/);
  await expect(b.pending).toHaveText(/^pending 1/);

  await b.toggle.click();
  await expect(b.editor).toHaveValue(/^A:.*:B$/s);
  await expect(a.editor).toHaveValue(await b.editor.inputValue());
  await expect(b.pending).toHaveText(/^pending 0/);
});

/** Selects the first occurrence of `text` in the editor of `editor`'s pane. */
const selectText = async (editor: Locator, text: string) => {
  const start = (await editor.inputValue()).indexOf(text);
  await select(editor, start, start + text.length);
};

/** The tooltip that shows `text`; tooltips are rendered at the end of the page, outside the panes. */
const tooltip = (page: Page, text: string | RegExp) => page.getByRole("tooltip").filter({ hasText: text });

test("hovering the seeded term shows the beginning of its details", async ({ page }) => {
  const a = pane(page, "A");
  await a.marks.first().hover();
  const tip = tooltip(page, "Event Sourcing");
  await expect(tip.getByTestId("concept-summary")).toHaveText(/^アプリケーションの状態を.*…$/);
});

test("a span linked to an existing concept as a new alias shows in the other pane's detail view", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await selectText(a.editor, "Sourcing");
  await a.annotateButton.click();
  await expect(a.panel.getByText("Event Sourcing")).toBeVisible();
  await a.panel.getByRole("button", { name: "別名に追加して関連付ける" }).click();
  await expect(a.panel).toHaveCount(0);

  await b.root.getByRole("button", { name: "Event Sourcing", exact: true }).click();
  await expect(b.detail.getByTestId("concept-aliases")).toHaveText(/Sourcing/);
  await expect(b.detail.getByText("「Event Sourcing」")).toBeVisible();
  await expect(b.detail.getByText("「Sourcing」")).toBeVisible();
});

test("a new concept is highlighted in both panes, and its details edited in one show in the other's tooltip", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await expect(b.marks).toHaveCount(1);

  await selectText(a.editor, "コマンド");
  await a.annotateButton.click();
  await a.panel.getByRole("button", { name: "「コマンド」を登録" }).click();
  await expect(a.marks).toHaveCount(2);
  await expect(b.marks).toHaveCount(2);
  await expect(b.root.getByRole("button", { name: "コマンド", exact: true })).toBeVisible();

  await a.marks.filter({ hasText: "コマンド" }).hover();
  await expect(tooltip(page, "詳細はまだありません")).toBeVisible();
  await tooltip(page, "コマンド").getByRole("button", { name: "詳細を開く" }).click();
  const details = a.detail.locator("textarea").first();
  await details.click();
  await page.keyboard.type("集約に送る操作の要求");
  await details.blur();

  await b.marks.filter({ hasText: "コマンド" }).hover();
  await expect(tooltip(page, "集約に送る操作の要求")).toBeVisible();
});

test("a memo is highlighted in both panes, and its tooltip shows the memo", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await selectText(a.editor, "ID");
  await a.annotateButton.click();
  await a.panel.getByRole("textbox", { name: "メモ" }).fill("文字ごとの ID ではなく piece と offset");
  await a.panel.getByRole("button", { name: "メモを付ける" }).click();

  await expect(b.marks).toHaveCount(2);
  await b.marks.filter({ hasText: "ID" }).hover();
  const tip = tooltip(page, "文字ごとの ID ではなく piece と offset");
  await expect(tip).toBeVisible();
  await expect(tip.getByText("メモ", { exact: true })).toBeVisible();
  // Memos are reached from their spans, not from the list of concepts.
  await expect(b.root.getByRole("button", { name: "ID", exact: true })).toHaveCount(0);
});

/** Selects the first occurrence of `text` in `view` by dragging the mouse over it, as a reader does. */
const dragSelect = async (page: Page, view: Locator, text: string) => {
  const box = await view.evaluate((element, target) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const index = node.textContent?.indexOf(target) ?? -1;
      if (index === -1) continue;
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + target.length);
      const rects = range.getClientRects();
      const first = rects[0]!;
      const last = rects[rects.length - 1]!;
      return { x1: first.left + 1, y1: first.top + first.height / 2, x2: last.right - 1, y2: last.top + last.height / 2 };
    }
    throw new Error(`${target} is not in the view`);
  }, text);
  await page.mouse.move(box.x1, box.y1);
  await page.mouse.down();
  await page.mouse.move(box.x2, box.y2, { steps: 5 });
  await page.mouse.up();
  return box;
};

test("selecting text in the view shows a menu above its end that annotates the selection", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  const menu = page.getByRole("toolbar", { name: "選択範囲の操作" });
  await expect(menu).toHaveCount(0);

  const selected = await dragSelect(page, a.view, "コマンド");
  await expect(menu).toBeVisible();
  // Above the end of the selection, its right edge at the selection's.
  const placed = (await menu.boundingBox())!;
  expect(placed.y + placed.height).toBeLessThan(selected.y2);
  expect(Math.abs(placed.x + placed.width - (selected.x2 + 1))).toBeLessThan(2);
  await menu.getByRole("button", { name: "注釈を付ける" }).click();
  await expect(menu).toHaveCount(0);

  await expect(a.panel.getByRole("heading", { name: "「コマンド」に注釈を付ける" })).toBeVisible();
  await a.panel.getByRole("button", { name: "「コマンド」を登録" }).click();
  await expect(b.marks.filter({ hasText: "コマンド" })).toHaveCount(1);
});

test("the selection menu closes when the selection is cleared", async ({ page }) => {
  const a = pane(page, "A");
  const menu = page.getByRole("toolbar", { name: "選択範囲の操作" });
  await dragSelect(page, a.view, "イベントの列");
  await expect(menu).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(menu).toHaveCount(0);
});
