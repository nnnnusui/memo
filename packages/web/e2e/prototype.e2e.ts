import { expect, test, type Locator, type Page } from "@playwright/test";

/** The pane of client `name`, and its parts. */
const pane = (page: Page, name: "A" | "B") => {
  const root = page.locator("section", { has: page.getByRole("heading", { name: `Client ${name}` }) });
  return {
    root,
    editor: root.locator("textarea"),
    toggle: root.getByRole("button", { name: /^(online|offline)$/ }),
    linkButton: root.getByRole("button", { name: "選択範囲を用語にする" }),
    marks: root.locator("p span[title]:not([title=''])"),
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

test("a selection linked to a new term is highlighted in both panes", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await expect(b.marks).toHaveCount(1);

  const text = await a.editor.inputValue();
  const start = text.indexOf("コマンド");
  await select(a.editor, start, start + "コマンド".length);
  await a.linkButton.click();

  await expect(a.marks).toHaveCount(2);
  await expect(b.marks).toHaveCount(2);
  await expect(b.marks.nth(1)).toHaveText("コマンド");
  await expect(b.marks.nth(1)).toHaveAttribute("title", "コマンド");
  await expect(b.root.getByRole("listitem").filter({ hasText: "コマンド" })).toBeVisible();
});
