import { expect, type Page } from "@playwright/test";

import { addAtEnd, annotate, expectText, menuOf, select, selectText, toolbarsOf } from "./text";
import { samplesStored, test } from "./test";
import { signIn } from "./signIn";

const notebook = (page: Page) => {
  const nav = page.getByRole("navigation", { name: "メモとトピック" });
  const memo = page.getByRole("article", { name: "メモ" });
  const side = page.getByRole("complementary", { name: "サイド" });
  return {
    memos: nav.getByRole("region", { name: "メモ" }),
    topics: nav.getByRole("region", { name: "トピック" }),
    memo,
    // The memo's own body comes first: the seeded memo's heading block, its title, then its text.
    title: memo.locator("[data-testid=text-block][data-heading]").first().getByTestId("editable-text"),
    editor: memo.locator("[data-testid=text-block]:not([data-heading])").first().getByTestId("editable-text"),
    first: memo.getByTestId("editable-text").first(),
    side,
    detail: side.getByRole("article", { name: "参照先の詳細" }),
    panel: page.getByRole("group", { name: "注釈" }),
  };
};

const seeded = /^Event Sourcing では/;

/**
 * Floated over the top left corner of `block`, and shown by focusing the block itself: the text of a text block, or the
 * frame of an embed.
 */
const toolbarOf = async (page: Page, block: ReturnType<Page["locator"]>) => {
  const testId = await block.getAttribute("data-testid");
  if (testId === "embed-block") await block.focus();
  else await block.getByTestId("editable-text").first().click();
  const toolbar = page.getByRole("toolbar", { name: testId === "embed-block" ? "セクションの操作" : "ブロックの操作" });
  await expect(toolbar).toHaveCount(1);
  return toolbar;
};

/** Of the text in focus. */
const addAfterOf = (page: Page) => toolbarsOf(page, "ブロック").below;

test.beforeEach(async ({ page }) => {
  await signIn(page, crypto.randomUUID());
  await expect(notebook(page).editor).toBeVisible(samplesStored);
  await expectText(notebook(page).editor, seeded);
  // The text shows before the role and the names of the topics arrive, which make it editable and move it.
  await expect(notebook(page).editor).toBeEditable();
  await expect(notebook(page).topics.getByRole("button", { name: "TCP/IP", exact: true })).toBeVisible();
});

test("a reload shows what was written before", async ({ page }) => {
  const n = notebook(page);
  await n.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("追記");
  await n.editor.blur();
  await expect(n.editor.locator('[data-status="pending"]')).toHaveCount(0);
  await page.reload();
  await expectText(n.editor, /変わらない。追記$/);
});

test("the top page opens the sample memo, listing the memos above the topics", async ({ page }) => {
  const n = notebook(page);
  await expectText(n.title, /^Learning notes$/);
  await expect(n.memos.getByRole("button", { name: "Learning notes" })).toHaveAttribute("aria-current", "true");
  await expect(n.topics.getByRole("button", { name: "Event Sourcing", exact: true })).toBeVisible();
  // A memo is not a topic.
  await expect(n.topics.getByRole("button", { name: "Learning notes" })).toHaveCount(0);
});

test("a new memo opens in the middle without a heading, named by its first line and written in place", async ({ page }) => {
  const n = notebook(page);
  await n.memos.getByRole("button", { name: "新しいメモ" }).click();
  await expect(n.memo.locator("[data-testid=text-block][data-heading]")).toHaveCount(0);
  await expect(n.memos.getByRole("button", { name: "無題のメモ" })).toHaveAttribute("aria-current", "true");

  await n.first.click();
  await page.keyboard.type("買い物");
  await page.keyboard.press("Enter");
  await page.keyboard.type("牛乳と卵");
  await n.first.blur();
  await expect(n.memos.getByRole("button", { name: "買い物" })).toHaveAttribute("aria-current", "true");

  await n.memos.getByRole("button", { name: "Learning notes" }).click();
  await expectText(n.editor, seeded);
  await n.memos.getByRole("button", { name: "買い物" }).click();
  await expectText(n.first, /^買い物\n牛乳と卵/);
});

test("a long name is cut with an ellipsis in the list of memos", async ({ page }) => {
  const n = notebook(page);
  await n.memos.getByRole("button", { name: "新しいメモ" }).click();
  await n.first.click();
  await page.keyboard.type("とても長いタイトルのメモで一覧の幅を超えてしまうかどうかを確かめるためのテキスト");
  await n.first.blur();
  const item = n.memos.getByRole("button", { name: /^とても長いタイトル/ });
  await expect(item).toHaveCSS("text-overflow", "ellipsis");
  const [inner, outer] = await item.evaluate((element) => [element.clientWidth, element.scrollWidth]);
  expect(outer).toBeGreaterThan(inner!);
  const list = await n.memos.boundingBox();
  const box = await item.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(list!.x + list!.width);
});

test("a block shows its toolbar while it holds the focus, and a heading the placeholder 見出し while it is empty", async ({ page }) => {
  const n = notebook(page);
  await n.memos.getByRole("button", { name: "新しいメモ" }).click();
  await expect(n.first).not.toHaveAttribute("data-placeholder");
  // Pointing at a block does not show its toolbar; focusing it does.
  await n.memo.getByTestId("text-block").hover();
  await expect(page.getByRole("toolbar", { name: "ブロックの操作" })).toHaveCount(0);
  await (await toolbarOf(page, n.memo.getByTestId("text-block"))).getByRole("button", { name: "見出し" }).click();
  await expect(n.first).toHaveAttribute("data-placeholder", "見出し");
  await n.first.click();
  await page.keyboard.type("題");
  await expect(n.first).not.toHaveAttribute("data-placeholder");
});

test("nothing is added before a heading", async ({ page }) => {
  const n = notebook(page);
  const toolbar = await toolbarOf(page, n.memo.locator("[data-testid=text-block][data-heading]"));
  await expect(toolbar.getByRole("button", { name: "見出し" })).toBeVisible();
  await expect(toolbar.getByRole("button", { name: /^直前に/ })).toHaveCount(0);
});

test("a block is added right after the focused one, and removed by Backspace pressed in it empty, not held", async ({ page }) => {
  const n = notebook(page);
  const blocks = n.memo.getByTestId("text-block");
  await n.title.click();
  await addAfterOf(page).getByRole("button", { name: "直後にテキストを追加" }).click();
  await expect(blocks).toHaveCount(3);
  // Between the seeded heading and its text.
  await expectText(blocks.nth(2).getByTestId("editable-text"), seeded);
  // The added block takes the focus.
  const added = blocks.nth(1).getByTestId("editable-text");
  await expect(added).toBeFocused();
  await page.keyboard.type("あい");

  // Holding Backspace clears the text and stops there, keeping the block.
  await page.keyboard.down("Backspace");
  await page.keyboard.down("Backspace");
  await page.keyboard.down("Backspace");
  await page.keyboard.down("Backspace");
  await page.keyboard.up("Backspace");
  await expectText(added, /^$/);
  await expect(blocks).toHaveCount(3);

  // A space counts as a character.
  await page.keyboard.type(" ");
  await page.keyboard.press("Backspace");
  await expect(blocks).toHaveCount(3);

  // Pressed again in the empty block, Backspace removes it and moves the caret to the end of the heading.
  await page.keyboard.press("Backspace");
  await expect(blocks).toHaveCount(2);
  await expect(n.title).toBeFocused();
  await page.keyboard.type("!");
  await expectText(n.title, /^Learning notes!$/);
});

test("annotating a memo offers no relation, and a topic opens on the right with its mention in the memo", async ({ page }) => {
  const n = notebook(page);
  await annotate(page, n.editor, "コマンド");
  await expect(n.panel.getByText("メモやコメントの本文からは、関係は示されません")).toBeVisible();
  await expect(n.panel.getByRole("combobox", { name: "関係" })).toHaveCount(0);
  await n.panel.getByRole("button", { name: "閉じる" }).click();

  await n.topics.getByRole("button", { name: "Event Sourcing", exact: true }).click();
  await expect(n.detail.getByRole("heading", { name: "Event Sourcing" })).toBeVisible();
  await expect(n.detail.getByRole("listitem").filter({ hasText: "「Event Sourcing」" })).toBeVisible();
});

test("the relation map opens on the right, and a memo opened from it goes to the middle", async ({ page }) => {
  const n = notebook(page);
  await n.memos.getByRole("button", { name: "新しいメモ" }).click();
  await expect(n.memos.getByRole("button", { name: "無題のメモ" })).toHaveAttribute("aria-current", "true");

  await page.getByRole("button", { name: "関係性マップ" }).click();
  const map = n.side.getByRole("region", { name: "関係性マップ" });
  await map.getByLabel("メモも描く").check();
  const node = map.getByTestId("relation-node").filter({ hasText: "Learning notes" });
  await node.click();
  await expectText(n.title, /^Learning notes$/);
  await expect(map).toBeVisible();
});

test("a section is added to a memo without a heading, named by its first line until its first block is made a heading", async ({ page }) => {
  const n = notebook(page);
  await n.title.click();
  await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
  const section = n.memo.getByTestId("embed-block");
  const named = section.locator("section").first();
  await expect(named).toHaveAccessibleName("無題のセクション");
  await expect(section.locator("[data-testid=text-block][data-heading]")).toHaveCount(0);
  const text = section.getByTestId("editable-text");
  await expect(text).toBeFocused();
  await page.keyboard.type("利点");
  await text.blur();
  await expect(named).toHaveAccessibleName("利点");

  const style = (await toolbarOf(page, section.getByTestId("text-block"))).getByRole("button", { name: "見出し" });
  await expect(style).toHaveAttribute("aria-pressed", "false");
  await style.click();
  await expect(style).toHaveAttribute("aria-pressed", "true");
  await expect(section.locator("[data-testid=text-block][data-heading]")).toHaveCount(1);

  await (await toolbarOf(page, section)).getByRole("button", { name: "セクションを外す" }).click();
  await expect(n.memo.getByTestId("embed-block")).toHaveCount(0);
  await expectText(n.editor, seeded);
});

test("blocks are added after the last text and after a section that ends the memo, and a section's text lines up with the text around it", async ({ page }) => {
  const n = notebook(page);
  await addAtEnd(page, n.memo, "セクション");
  const section = n.memo.getByTestId("embed-block");
  await expect(section).toHaveCount(1);
  await addAtEnd(page, n.memo, "テキスト");
  const blocks = n.memo.getByTestId("text-block");
  // The seeded heading and text, the section's text, then the added block.
  await expect(blocks).toHaveCount(4);
  await expect(blocks.last().getByTestId("editable-text")).toBeFocused();
  await expect(blocks.last().locator("xpath=ancestor::*[@data-testid='embed-block']")).toHaveCount(0);

  const left = async (block: ReturnType<Page["locator"]>) =>
    (await block.getByTestId("editable-text").first().boundingBox())!.x;
  expect(await left(section.getByTestId("text-block"))).toBeCloseTo(await left(blocks.first()), 0);
});

test("the memos and the topics share the left column half and half, and the columns are resized by their edges", async ({ page }) => {
  const n = notebook(page);
  const nav = page.getByRole("navigation", { name: "メモとトピック" });
  const heightOf = async (region: typeof n.memos) => (await region.boundingBox())!.height;
  expect(Math.abs(await heightOf(n.memos) - await heightOf(n.topics))).toBeLessThan(2);

  const split = page.getByRole("separator", { name: "メモとトピックの高さの割合" });
  for (let step = 0; step < 4; step++) await split.press("ArrowUp");
  expect(await heightOf(n.memos)).toBeLessThan(await heightOf(n.topics) - 100);

  const width = (await nav.boundingBox())!.width;
  await page.getByRole("separator", { name: "メモとトピックの幅" }).press("ArrowRight");
  await expect.poll(async () => (await nav.boundingBox())!.width).toBe(width + 16);

  await n.topics.getByRole("button", { name: "太郎" }).click();
  const sideWidth = (await n.side.boundingBox())!.width;
  await page.getByRole("separator", { name: "サイドの幅" }).press("ArrowLeft");
  await expect.poll(async () => (await n.side.boundingBox())!.width).toBe(sideWidth + 16);
});

test("the left column is closed and opened again by the toggle in the header, keeping its width", async ({ page }) => {
  const nav = page.getByRole("navigation", { name: "メモとトピック" });
  const toggle = page.getByRole("button", { name: "メモとトピック", exact: true });
  await page.getByRole("separator", { name: "メモとトピックの幅" }).press("ArrowRight");
  const width = (await nav.boundingBox())!.width;

  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(nav).toBeHidden();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(nav).toBeVisible();
  expect((await nav.boundingBox())!.width).toBe(width);

  await nav.getByRole("button", { name: "メモとトピックを閉じる" }).click();
  await expect(nav).toBeHidden();
});

test("the sizes of the columns and the share of the memos are restored when the page is opened again", async ({ page }) => {
  const n = notebook(page);
  const nav = page.getByRole("navigation", { name: "メモとトピック" });
  await page.getByRole("separator", { name: "メモとトピックの幅" }).press("ArrowRight");
  for (let step = 0; step < 4; step++) await page.getByRole("separator", { name: "メモとトピックの高さの割合" }).press("ArrowUp");
  await n.topics.getByRole("button", { name: "太郎" }).click();
  await page.getByRole("separator", { name: "サイドの幅" }).press("ArrowLeft");
  const sizes = async () => ({
    nav: (await nav.boundingBox())!.width,
    memos: Math.round((await n.memos.boundingBox())!.height),
    side: (await n.side.boundingBox())!.width,
  });
  const before = await sizes();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("memo.layout:")).sort()))
    .toEqual(["memo.layout:notebook-lists", "memo.layout:notebook-memo_share", "memo.layout:notebook-side"]);

  await page.reload();
  await expectText(n.editor, seeded);
  await n.topics.getByRole("button", { name: "太郎" }).click();
  await expect.poll(sizes).toEqual(before);
});

test("a button whose icon cannot be loaded shows its name", async ({ page }) => {
  const map = page.getByRole("banner").getByRole("button", { name: "関係性マップ" });
  await expect(map.locator("svg")).toBeVisible();
  await expect(map).toHaveText("");
  await page.route("https://api.iconify.design/**", (route) => route.abort());
  await page.reload();
  await expect(map).toHaveText("関係性マップ");
});

test("a press on another text right after typing moves the focus and the caret there", async ({ page }) => {
  const n = notebook(page);
  await n.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("追記");
  await n.title.click();
  await expect(n.title).toBeFocused();
  await expectText(n.editor, /追記$/);
  await page.keyboard.press("End");
  await page.keyboard.type("！");
  await expectText(n.title, /！$/);
  await expect(n.title).toBeFocused();
});

/** The item that the arrow keys are at in the toolbar that has the focus. */
const activeOf = (page: Page) => page.locator("[role=toolbar]:focus [data-active]");

test("Ctrl+. leads from a text into the toolbar of its block, the arrow keys along it, and Escape or Tab back to the caret", async ({ page }) => {
  const n = notebook(page);
  const toolbar = await toolbarOf(page, n.memo.getByTestId("text-block").last());
  const editor = n.memo.getByTestId("text-block").last().getByTestId("editable-text");
  const active = activeOf(page);
  await page.keyboard.press("ControlOrMeta+End");
  // The draft is committed as the focus leaves, which draws the text anew.
  await page.keyboard.type("追");
  await page.keyboard.press("Control+.");
  await expect(toolbar).toBeFocused();
  for (const name of ["直前にテキストを追加", "直前にセクションを追加", "直前にテキストを追加"]) {
    await expect(active).toHaveAccessibleName(name);
    await page.keyboard.press("ArrowRight");
  }
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  await expect(toolbar).toBeVisible();
  for (const [key, typed] of [["Shift+Tab", "記"], ["Tab", "し"]] as const) {
    await page.keyboard.type(typed);
    await page.keyboard.press("Control+.");
    await expect(toolbar).toBeFocused();
    await page.keyboard.press(key);
    await expect(editor).toBeFocused();
  }
  await page.keyboard.type("た");
  await expectText(editor, /追記した$/);

  const blocks = n.memo.getByTestId("text-block");
  const count = await blocks.count();
  await page.keyboard.press("Control+.");
  await page.keyboard.press("Enter");
  await expect(blocks).toHaveCount(count + 1);
  await expect(blocks.nth(count - 1).getByTestId("editable-text")).toBeFocused();
});

test("Ctrl+. leads into the toolbar of a selection first, then into that of its block, and Escape keeps the selection", async ({ page }) => {
  const n = notebook(page);
  await n.editor.click();
  await selectText(n.editor, "Event");
  await expect(menuOf(page)).toBeVisible();
  await page.keyboard.press("Control+.");
  await expect(menuOf(page)).toBeFocused();
  await page.keyboard.press("Control+.");
  await expect(page.getByRole("toolbar", { name: "ブロックの操作" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(n.editor).toBeFocused();
  expect(await page.evaluate(() => document.getSelection()!.toString())).toBe("Event");

  await page.keyboard.press("Control+.");
  await expect(activeOf(page)).toHaveAccessibleName("注釈を付ける");
  await page.keyboard.press("Enter");
  await expect(n.panel).toBeVisible();
  // The selection is cleared, and the caret is where it ended.
  await expect(n.editor).toBeFocused();
  await expect(menuOf(page)).toHaveCount(0);
  await page.keyboard.type("！");
  await expectText(n.editor, /^Event！ Sourcing/);
});

test("Ctrl+. goes on from a text to its section and the one around it, whose rails tell the nearest, each left of the one around it", async ({ page }) => {
  const n = notebook(page);
  await addAtEnd(page, n.memo, "セクション");
  const outer = n.memo.getByTestId("embed-block").first();
  await expect(outer.getByTestId("editable-text")).toBeFocused();
  await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
  const inner = outer.getByTestId("embed-block");
  const text = inner.getByTestId("editable-text");
  await expect(text).toBeFocused();
  await addAtEnd(page, n.memo, "セクション");
  const alone = n.memo.getByTestId("embed-block").last();
  await expect(alone.getByTestId("editable-text")).toBeFocused();

  const railOf = (section: ReturnType<Page["locator"]>) => section.locator("> [data-testid=rail]");
  const xOf = async (section: ReturnType<Page["locator"]>) => (await railOf(section).boundingBox())!.x;
  expect(await xOf(outer)).toBeCloseTo(await xOf(alone), 0);
  expect(await xOf(inner)).toBeLessThan(await xOf(outer));
  expect(await xOf(outer)).toBeLessThan((await text.boundingBox())!.x);

  await text.click();
  await expect(railOf(inner)).toHaveAttribute("data-focus", "nearest");
  await expect(railOf(outer)).toHaveAttribute("data-focus", "around");
  await expect(railOf(alone)).not.toHaveAttribute("data-focus");
  const toolbars = page.getByRole("toolbar", { name: "セクションの操作" });
  await expect(toolbars).toHaveCount(2);
  const shownToolbar = toolbarsOf(page, "セクション").above;
  await expect(shownToolbar).toHaveCount(1);
  const endOf = async (toolbar: ReturnType<Page["locator"]>) => {
    const box = (await toolbar.boundingBox())!;
    return box.x + box.width;
  };
  expect(Math.abs(await endOf(shownToolbar) - await xOf(inner))).toBeLessThanOrEqual(2);
  const top = (await text.boundingBox())!.y;
  for (const toolbar of [shownToolbar, page.getByRole("toolbar", { name: "ブロックの操作" })]) {
    const { y, height } = (await toolbar.boundingBox())!;
    expect(Math.abs(y + height - top)).toBeLessThan(12);
  }
  expect((await page.getByRole("toolbar", { name: "ブロックの操作" }).boundingBox())!.x).toBeGreaterThanOrEqual(await xOf(outer));

  await page.keyboard.press("Control+.");
  await expect(page.getByRole("toolbar", { name: "ブロックの操作" })).toBeFocused();
  await page.keyboard.press("Control+.");
  await expect(page.locator("[role=toolbar][aria-label=セクションの操作]:focus")).toHaveCount(1);
  await expect(railOf(inner)).toHaveAttribute("data-focus", "nearest");
  await page.keyboard.press("Control+.");
  await expect(railOf(outer)).toHaveAttribute("data-focus", "nearest");
  const focusedToolbar = page.locator("[role=toolbar][aria-label=セクションの操作]:focus");
  await expect(focusedToolbar).toHaveCSS("opacity", "1");
  await expect(focusedToolbar).toHaveCSS("outline-style", "solid");
  await expect(focusedToolbar).toHaveCSS("outline-width", "2px");
  await expect.poll(async () => Math.abs(await endOf(focusedToolbar) - await xOf(outer))).toBeLessThanOrEqual(2);
  // From the last, back to the text.
  await page.keyboard.press("Control+.");
  await expect(text).toBeFocused();

  // A press on the rail of a section selects it, also beside what is nested in it.
  await railOf(outer).click();
  await expect(outer).toBeFocused();
  await expect(railOf(inner)).not.toHaveAttribute("data-focus");
});

test("the arrow keys take a text just added out of its sections step by step and back, until something is written", async ({ page }) => {
  const n = notebook(page);
  const sections = n.memo.getByTestId("embed-block");
  const blocks = n.memo.getByTestId("text-block");
  const focused = n.memo.locator("[data-testid=editable-text]:focus");
  const key = (name: string) => guidesOf(page).filter({ hasText: new RegExp(`^${name}(新|前|次|セ)`) });
  /** How many sections are around the focus, and in the memo. */
  const place = () => page.evaluate(() => {
    const around = (each: Element | null | undefined): number => {
      const section = each?.closest("[data-testid=embed-block]");
      return section ? 1 + around(section.parentElement) : 0;
    };
    const text = document.activeElement;
    return [text?.matches("[data-testid=editable-text]") ? around(text) : -1, document.querySelectorAll("article[aria-label=メモ] [data-testid=embed-block]").length];
  });
  await n.title.click();
  await page.keyboard.press("Control+Enter");
  await expect.poll(place).toEqual([0, 0]);
  await expect(key("←")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect.poll(place).toEqual([1, 1]);
  // Nothing comes before it in the section, so it goes no further in.
  await expect(key("←")).toHaveText("←セクションの外へ出す");
  await expect(key("→")).toHaveCount(0);
  await page.keyboard.type("外");
  await expect(key("←")).toHaveCount(0);
  await page.keyboard.press("Control+Enter");
  await expect.poll(place).toEqual([1, 1]);
  await expect(key("→")).toHaveText("→新しいセクションにする");
  await page.keyboard.press("ArrowRight");
  await expect.poll(place).toEqual([2, 2]);
  await page.keyboard.type("内");
  await page.keyboard.press("Control+Enter");
  await expect(blocks).toHaveCount(5);

  const way = [[2, 2], [2, 3], [1, 2], [1, 3], [0, 2]];
  const guides = ["次のセクションにする", "セクションの外へ出す", "次のセクションにする", "セクションの外へ出す"];
  for (const [index, guide] of guides.entries()) {
    await expect.poll(place).toEqual(way[index]);
    await expect(key("←")).toHaveText(`←${guide}`);
    await page.keyboard.press("ArrowLeft");
  }
  await expect.poll(place).toEqual(way[4]);
  await expect(key("←")).toHaveCount(0);
  for (const to of way.slice(0, 4).reverse()) {
    await page.keyboard.press("ArrowRight");
    await expect.poll(place).toEqual(to);
  }
  await expect(blocks).toHaveCount(5);

  // By the buttons, which are there for any empty text.
  const { above } = toolbarsOf(page, "ブロック");
  await above.getByRole("button", { name: "字上げ" }).click();
  await expect.poll(place).toEqual([2, 3]);
  await expect(above.getByRole("button", { name: "字下げ" })).toHaveAttribute("title", "前のセクションに入れる");
  await above.getByRole("button", { name: "字下げ" }).click();
  await expect.poll(place).toEqual([2, 2]);

  // Written in, the keys move the caret.
  await page.keyboard.type("節");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("一");
  await expectText(focused, /^一節$/);
  await expect(above.getByRole("button", { name: "字下げ" })).toHaveCount(0);
  await expect(sections).toHaveCount(2);
  await expect(page.getByTestId("operation-rejected")).toHaveCount(0);
});

test("opening a memo, adding a text and holding Ctrl in it have Solid report no mistake", async ({ page }) => {
  const reports: string[] = [];
  page.on("console", (message) => {
    if (/STRICT_READ_UNTRACKED|EFFECT_WRITES_OWN_SOURCE|EFFECT_RELAY_TEAR/.test(message.text())) reports.push(message.text());
  });
  const n = notebook(page);
  await page.reload();
  await expect(n.editor).toBeEditable(samplesStored);
  await n.title.click();
  await page.keyboard.press("Control+Enter");
  await expect(n.memo.getByTestId("text-block")).toHaveCount(3);
  await expect(n.memo.getByTestId("text-block").nth(1).getByTestId("editable-text")).toBeFocused();
  await page.keyboard.type("あ");
  await n.editor.click();
  await page.keyboard.down("Control");
  await expect(toolbarsOf(page, "ブロック").above.getByTestId("next-key-hint")).toBeVisible();
  await page.keyboard.up("Control");
  // A relay is reported only once it has repeated.
  for (let count = 4; count <= 7; count++) {
    await n.title.click();
    await page.keyboard.press("Control+Enter");
    await expect(n.memo.getByTestId("text-block")).toHaveCount(count);
    await expect(n.memo.getByTestId("text-block").nth(1).getByTestId("editable-text")).toBeFocused();
    await n.title.click();
    await expect(guidesOf(page).filter({ hasText: "改行" })).toHaveCount(1);
  }
  expect(reports).toEqual([]);
});

test("a text switched to editing and back from the menu on a selection keeps the focus", async ({ page }) => {
  const n = notebook(page);
  for (const [name, editable] of [["メモ帳の編集を終える", "false"], ["メモ帳を編集", "plaintext-only"]] as const) {
    await selectText(n.editor, "イベント");
    await menuOf(page).getByRole("button", { name }).click();
    await expect(n.editor).toHaveAttribute("contenteditable", editable);
    await expect(n.editor).toBeFocused();
  }
});

test("a text just added is sent once the focus leaves it or something is written, and only where it is then", async ({ page }) => {
  const n = notebook(page);
  const sections = n.memo.getByTestId("embed-block");
  const focused = n.memo.locator("[data-testid=editable-text]:focus");
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/command")) sent.push((request.postDataJSON() as { command: { kind: string } }).command.kind);
  });
  await n.title.click();
  await page.keyboard.press("Control+Enter");
  for (const [key, count] of [["ArrowRight", 1], ["ArrowLeft", 0], ["ArrowRight", 1]] as const) {
    await expect(focused).not.toHaveText(/./);
    await page.keyboard.press(key);
    await expect(sections).toHaveCount(count);
  }
  await expect(sections.getByTestId("editable-text")).toBeFocused();
  // Into its toolbar and back is not leaving it.
  await page.keyboard.press("Control+.");
  await expect(toolbarsOf(page, "ブロック").above).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sections.getByTestId("editable-text")).toBeFocused();
  // Longer than a command takes to be sent.
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);
  await n.title.click();
  await expect.poll(() => sent).toEqual(["create", "create", "create", "addBlock", "addBlock"]);

  // Removed before it is left, it is never sent.
  await page.keyboard.press("Control+Enter");
  await expect(n.memo.getByTestId("text-block")).toHaveCount(4);
  await expect(focused).not.toHaveText(/./);
  await page.keyboard.press("Backspace");
  await expect(n.memo.getByTestId("text-block")).toHaveCount(3);
  await expect(n.title).toBeFocused();
  await page.waitForTimeout(500);
  expect(sent).toHaveLength(5);

  // Written in, with the focus still in it.
  await sections.getByTestId("editable-text").click();
  await addAfterOf(page).getByRole("button", { name: "直後にテキストを追加" }).click();
  await expect(sections).toHaveCount(1);
  await expect(n.memo.getByTestId("text-block")).toHaveCount(4);
  await expect(focused).not.toHaveText(/./);
  await page.keyboard.type("節");
  await expect.poll(() => sent.slice(5)).toEqual(["create", "addBlock", "writeText"]);
  await expect(n.memo.locator('[data-status="pending"]')).toHaveCount(0);
  await expect(page.getByTestId("operation-rejected")).toHaveCount(0);
  await page.reload();
  await expect(sections.getByTestId("editable-text")).toHaveCount(2, samplesStored);
  await expectText(sections.getByTestId("editable-text").last(), /^節$/);
});

test("a section goes with its last block, and so does one around it that has nothing else", async ({ page }) => {
  const n = notebook(page);
  const sections = n.memo.getByTestId("embed-block");
  await n.title.click();
  await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
  await expect(sections.getByTestId("editable-text")).toBeFocused();
  // A section does not start with a section.
  await expect(toolbarsOf(page, "ブロック").above.getByRole("button", { name: "直前にセクションを追加" })).toHaveCount(0);
  await page.keyboard.press("Backspace");
  await expect(sections).toHaveCount(0);
  await expect(n.title).toBeFocused();

  await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
  await expect(sections.getByTestId("editable-text")).toBeFocused();
  await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
  await expect(sections).toHaveCount(2);
  await expect(sections.last().getByTestId("editable-text")).toBeFocused();
  await sections.first().getByTestId("editable-text").first().click();
  await page.keyboard.press("Backspace");
  await expect(sections.first().getByTestId("text-block")).toHaveCount(1);
  await sections.last().locator("> [data-testid=rail]").click();
  await toolbarsOf(page, "セクション").above.getByRole("button", { name: "セクションを外す" }).click();
  await expect(sections).toHaveCount(0);
  await expect(n.memo.getByTestId("text-block")).toHaveCount(2);
});

test("the toolbars are faint until used, and holding Ctrl tells the keys that lead into each", async ({ page }) => {
  const n = notebook(page);
  const { above, below } = toolbarsOf(page, "ブロック");
  const arrow = page.getByTestId("arrow-key-hint");
  await n.title.click();
  for (const bar of [above, below]) await expect(bar).toHaveCSS("opacity", "0.15");
  // At once, before the keys are told.
  await stopClock(page);
  await page.keyboard.down("Control");
  for (const bar of [above, below]) await expect(bar).toHaveCSS("opacity", "1");
  await expect(page.getByTestId("next-key-hint")).toHaveCount(0);
  await page.keyboard.up("Control");
  await page.clock.resume();
  for (const bar of [above, below]) await expect(bar).toHaveCSS("opacity", "0.15");
  await page.keyboard.down("Control");
  await expect(above.getByTestId("next-key-hint")).toBeVisible();
  // It leads there only from the toolbars.
  await expect(arrow).toHaveCount(0);
  // With Ctrl still held.
  await page.keyboard.press(".");
  await expect(above).toBeFocused();
  await expect(below.getByTestId("arrow-key-hint")).toHaveText("↓");
  await page.keyboard.press("ArrowDown");
  await expect(below).toBeFocused();
  await expect(above.getByTestId("arrow-key-hint")).toHaveText("↑");
  await expect(arrow).toHaveCount(1);
  await page.keyboard.up("Control");
  await expect(arrow).toHaveCount(0);
  for (const bar of [above, below]) await expect(bar).toHaveCSS("opacity", "1");
  await page.keyboard.press("Escape");
  for (const bar of [above, below]) await expect(bar).toHaveCSS("opacity", "0.15");

  // Those of a section are solid once the section is pressed at its rail, and faint with the focus in its text.
  await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
  const section = n.memo.getByTestId("embed-block");
  await expect(section.getByTestId("editable-text")).toBeFocused();
  const ofSection = toolbarsOf(page, "セクション");
  await page.mouse.move(0, 0);
  for (const bar of [ofSection.above, ofSection.below]) await expect(bar).toHaveCSS("opacity", "0.15");
  await section.locator("> [data-testid=rail]").click();
  for (const bar of [ofSection.above, ofSection.below]) await expect(bar).toHaveCSS("opacity", "1");
});

test("holding Ctrl in a toolbar shows the left and right keys at the items beside the active one, and none around an end", async ({ page }) => {
  const n = notebook(page);
  const { above, below } = toolbarsOf(page, "ブロック");
  const hints = page.getByTestId("item-key-hint");
  /** The names of the items that the hints are over, by their keys. */
  const led = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-testid=item-key-hint]")].map((hint) => {
    // Without the sway of the hint.
    const left = hint.parentElement!.getBoundingClientRect().left + hint.parentElement!.clientLeft + Number.parseFloat((hint as HTMLElement).style.left) + 14;
    const item = [...hint.parentElement!.querySelectorAll("button")].find((each) => {
      const box = each.getBoundingClientRect();
      return box.left < left && left < box.right;
    });
    return [hint.textContent, item?.ariaLabel];
  })));
  await n.title.click();
  await page.keyboard.press("Control+.");
  await expect(above).toBeFocused();
  await expect(activeOf(page)).toHaveAccessibleName("見出し");
  // The only item of a heading.
  await page.keyboard.down("Control");
  await expect(below.getByTestId("arrow-key-hint")).toBeVisible();
  await expect(hints).toHaveCount(0);
  await page.keyboard.up("Control");
  await page.keyboard.press("Enter");
  await expect(above.getByRole("button")).toHaveCount(3);
  await expect(hints).toHaveCount(0);
  await page.keyboard.down("Control");
  await expect.poll(led).toEqual({ "→": "直前にテキストを追加" });
  // With Ctrl still held.
  await page.keyboard.press("ArrowRight");
  await expect(activeOf(page)).toHaveAccessibleName("直前にテキストを追加");
  await expect.poll(led).toEqual({ "←": "見出し", "→": "直前にセクションを追加" });
  await page.keyboard.press("End");
  await expect.poll(led).toEqual({ "←": "直前にテキストを追加" });
  await page.keyboard.press("ArrowDown");
  await expect(below).toBeFocused();
  await expect.poll(led).toEqual({ "→": "直後にセクションを追加" });
  await page.keyboard.up("Control");
  await expect(hints).toHaveCount(0);
});

test("from the toolbar of a section, those that Ctrl+. came from and leads to next show too", async ({ page }) => {
  const n = notebook(page);
  await n.title.click();
  for (const name of ["外", "中", "内"]) {
    await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
    await expect(n.memo.locator("[data-testid=editable-text]:focus")).toHaveText("");
    await expect(n.title).not.toBeFocused();
    await page.keyboard.type(name);
    await expect(n.memo.getByTestId("embed-block").last()).toContainText(name);
  }
  /** Of the sections from the innermost outwards. */
  const shown = () => page.locator("[data-popover][aria-label=セクションの操作]").evaluateAll((groups) => {
    const topOf = (group: Element) => group.querySelector("[role=toolbar]")!.getBoundingClientRect().top;
    return groups.sort((a, b) => topOf(b) - topOf(a)).map((group) => !group.hasAttribute("data-outer"));
  });
  const focused = page.locator("[role=toolbar]:focus");
  await expect.poll(shown).toEqual([true, false, false]);
  await page.keyboard.press("Control+.");
  await expect(focused).toHaveAccessibleName("ブロックの操作");
  await expect.poll(shown).toEqual([true, false, false]);
  for (const sections of [[true, true, false], [true, true, true], [false, true, true]]) {
    await page.keyboard.press("Control+.");
    await expect(focused).toHaveAccessibleName("セクションの操作");
    await expect.poll(shown).toEqual(sections);
  }
  // The next one is as any other: faint, then solid with Ctrl, then with its key.
  await page.keyboard.press("Escape");
  for (let count = 0; count < 2; count++) await page.keyboard.press("Control+.");
  const next = page.locator("[data-popover][aria-label=セクションの操作]:not([data-outer]):not(:focus-within)").getByRole("toolbar", { name: "セクションの操作" });
  await expect(next).toHaveCSS("opacity", "0.15");
  await page.keyboard.down("Control");
  await expect(next).toHaveCSS("opacity", "1");
  await expect(next.getByTestId("next-key-hint")).toBeVisible();
  await page.keyboard.up("Control");
});

test("the toolbar of a selection gives way as Ctrl+. leads on from it, and is back with the focus in the text", async ({ page }) => {
  const n = notebook(page);
  const focused = page.locator("[role=toolbar]:focus");
  await n.title.click();
  await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
  const text = n.memo.getByTestId("embed-block").getByTestId("editable-text");
  await expect(text).toBeFocused();
  await page.keyboard.type("節の文");
  await selectText(text, "節の");
  for (const [name, opacity] of [["選択範囲の操作", "1"], ["ブロックの操作", "0.15"], ["セクションの操作", "0"]] as const) {
    // With Ctrl still held too.
    await page.keyboard.down("Control");
    await page.keyboard.press(".");
    await expect(focused).toHaveAccessibleName(name);
    await expect(menuOf(page)).toHaveCSS("opacity", opacity);
    await page.keyboard.up("Control");
    await expect(menuOf(page)).toHaveCSS("opacity", opacity);
  }
  await page.keyboard.press("Escape");
  await expect(text).toBeFocused();
  await expect(menuOf(page)).toHaveCSS("opacity", "1");
});

test("holding Ctrl marks where Ctrl+Enter adds a text, at the end of the text or of the section in focus", async ({ page }) => {
  const n = notebook(page);
  const hint = page.getByTestId("insertion-hint");
  const endOf = async (block: ReturnType<Page["locator"]>) => {
    const { y, height } = (await block.boundingBox())!;
    return y + height;
  };
  const expectAt = async (block: ReturnType<Page["locator"]>) => {
    await page.keyboard.down("Control");
    await expect(hint).toHaveText("Ctrl+Enter");
    const top = (await hint.boundingBox())!.y;
    expect(top - await endOf(block)).toBeGreaterThanOrEqual(0);
    expect(top - await endOf(block)).toBeLessThan(8);
    const [line, text] = [(await hint.boundingBox())!, (await block.getByTestId("editable-text").first().boundingBox())!];
    expect(Math.abs(line.x - text.x)).toBeLessThan(1);
    expect(Math.abs(line.width - text.width)).toBeLessThan(1);
    await page.keyboard.up("Control");
    await expect(hint).toHaveCount(0);
  };
  await n.title.click();
  await expect(hint).toHaveCount(0);
  // The line at once, before its key is told.
  await stopClock(page);
  await page.keyboard.down("Control");
  await expect(page.getByTestId("insertion-line")).toBeVisible();
  await expect(hint).toHaveText("");
  await page.keyboard.up("Control");
  await expect(hint).toHaveCount(0);
  await page.clock.resume();
  await expectAt(n.memo.getByTestId("text-block").first());
  await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
  const section = n.memo.getByTestId("embed-block");
  await expect(section.getByTestId("editable-text")).toBeFocused();
  await page.keyboard.type("節");
  await page.keyboard.press("Control+Enter");
  await expect(section.getByTestId("text-block")).toHaveCount(2);
  await section.getByTestId("editable-text").first().click();
  await expectAt(section.getByTestId("text-block").first());
  await section.locator("> [data-testid=rail]").click();
  await expectAt(section);
  await page.keyboard.press("Control+.");
  await expectAt(section);

  // Nothing is added from a tooltip.
  await n.editor.click();
  await n.memo.getByTestId("editable-text").last().click();
  await select(n.memo.getByTestId("editable-text").last(), 3);
  await page.keyboard.press("Control+.");
  await expect(tipOf(page).locator(":focus")).toHaveCount(1);
  await page.keyboard.down("Control");
  await expect(page.getByTestId("next-key-hint")).toBeVisible();
  await expect(hint).toHaveCount(0);
  await page.keyboard.up("Control");
});

test("the lower toolbar adds after a text or a section, at its lower end, and takes no room", async ({ page }) => {
  const n = notebook(page);
  const [ofText, ofSection] = [toolbarsOf(page, "ブロック"), toolbarsOf(page, "セクション")];
  await n.title.click();
  await ofText.below.getByRole("button", { name: "直後にセクションを追加" }).click();
  const outer = n.memo.getByTestId("embed-block").first();
  await expect(outer.getByTestId("editable-text")).toBeFocused();
  await ofText.below.getByRole("button", { name: "直後にセクションを追加" }).click();
  const inner = outer.getByTestId("embed-block");
  const text = inner.getByTestId("editable-text");
  await expect(text).toBeFocused();
  await page.keyboard.type("内側");

  const boxOf = async (part: ReturnType<Page["locator"]>) => (await part.boundingBox())!;
  const expectBelow = (bar: ReturnType<Page["locator"]>, block: ReturnType<Page["locator"]>) => expect.poll(async () => {
    const [of, at] = [await boxOf(block), await boxOf(bar)];
    return Math.abs(at.y - of.y - of.height);
  }).toBeLessThan(6);
  await expectBelow(ofText.below, inner.getByTestId("text-block"));
  await expectBelow(ofSection.below, inner);
  // That of the section ends at its rail, and that of the text starts with the text.
  const [section, block] = [await boxOf(ofSection.below), await boxOf(ofText.below)];
  expect(section.x + section.width).toBeLessThanOrEqual(block.x);

  const last = n.memo.getByTestId("text-block").last();
  const shown = (await boxOf(last)).y;
  await n.title.click();
  await expect(ofSection.group).toHaveCount(0);
  expect((await boxOf(last)).y).toBe(shown);

  const railOf = (each: ReturnType<Page["locator"]>) => each.locator("> [data-testid=rail]");
  await railOf(outer).click();
  await expect(ofText.group).toHaveCount(0);
  await expectBelow(ofSection.below, outer);
  await railOf(inner).click();
  await ofSection.below.getByRole("button", { name: "直後にテキストを追加" }).click();
  await expect(outer.getByTestId("text-block")).toHaveCount(3);
  await expect(inner.getByTestId("text-block")).toHaveCount(1);
  await expect(outer.getByTestId("text-block").last().getByTestId("editable-text")).toBeFocused();

  await page.getByRole("button", { name: "メモ帳の編集を終える" }).click();
  await outer.click({ position: { x: 3, y: 3 } });
  await expect(ofSection.above).toBeVisible();
  await expect(ofSection.below).toHaveCount(0);
});

test("the up and down arrow keys switch between the toolbars above and below, which are one stop of Ctrl+. and Tab", async ({ page }) => {
  const n = notebook(page);
  const { above, below } = toolbarsOf(page, "ブロック");
  await n.editor.click();
  await page.keyboard.press("Control+.");
  await expect(above).toBeFocused();
  await expect(guidesOf(page).filter({ hasText: "↑↓" })).toHaveText("↑↓上下のツールバーを切り替え");
  await page.keyboard.press("ArrowDown");
  await expect(below).toBeFocused();
  await expect(activeOf(page)).toHaveAccessibleName("直後にテキストを追加");
  await page.keyboard.press("ArrowRight");
  await expect(activeOf(page)).toHaveAccessibleName("直後にセクションを追加");
  for (const bar of [above, below, above]) {
    await page.keyboard.press("ArrowUp");
    await expect(bar).toBeFocused();
  }
  // From either, the keys lead back to the text, and into the upper one again.
  for (const key of ["Tab", "Shift+Tab", "Escape", "Control+."]) {
    await page.keyboard.press("ArrowDown");
    await expect(below).toBeFocused();
    await page.keyboard.press(key);
    await expect(n.editor).toBeFocused();
    await page.keyboard.press("Control+.");
    await expect(above).toBeFocused();
  }
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(n.memo.getByTestId("text-block")).toHaveCount(3);
  await expect(n.memo.getByTestId("editable-text").last()).toBeFocused();
});

test("a memo that lost its last block offers to add its first", async ({ page }) => {
  const n = notebook(page);
  await n.memos.getByRole("button", { name: "新しいメモ" }).click();
  await expect(n.memo.getByTestId("text-block")).toHaveCount(1);
  const first = n.memo.getByRole("toolbar", { name: "最初のブロックを追加" });
  await expect(first).toHaveCount(0);
  await n.first.click();
  await page.keyboard.press("Backspace");
  await first.getByRole("button", { name: "テキストを追加" }).click();
  await expect(n.first).toBeFocused();
  await expect(first).toHaveCount(0);
});

test("Ctrl+Enter adds a text after what has the focus, a text or a section, also from its toolbar", async ({ page }) => {
  const n = notebook(page);
  const blocks = n.memo.getByTestId("text-block");
  const textOf = (index: number) => blocks.nth(index).getByTestId("editable-text");
  await n.title.click();
  await page.keyboard.press("ControlOrMeta+End");
  // The draft is kept.
  await page.keyboard.type("!");
  await page.keyboard.press("Control+Enter");
  await expect(blocks).toHaveCount(3);
  await expect(textOf(1)).toBeFocused();
  await page.keyboard.type("一");
  await expectText(n.title, /^Learning notes!$/);

  await n.title.click();
  await page.keyboard.press("Control+.");
  await expect(page.getByRole("toolbar", { name: "ブロックの操作" })).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect(blocks).toHaveCount(4);
  await expect(textOf(1)).toBeFocused();
  await expectText(textOf(2), /^一$/);

  // The empty text becomes a section in its place.
  await page.keyboard.press("Control+.");
  await expect(activeOf(page)).toHaveAccessibleName("字下げ");
  await page.keyboard.press("Enter");
  const section = n.memo.getByTestId("embed-block");
  await expect(section.getByTestId("editable-text")).toBeFocused();
  await expect(blocks).toHaveCount(4);
  await expectText(textOf(2), /^一$/);
  await page.keyboard.type("節");
  await expect(page.getByRole("button", { name: "字下げ" })).toHaveCount(0);

  await page.keyboard.press("Control+.");
  await page.keyboard.press("Control+.");
  await expect(page.locator("[role=toolbar][aria-label=セクションの操作]:focus")).toHaveCount(1);
  await expect(guidesOf(page).filter({ hasText: "CtrlEnter" })).toHaveText("CtrlEnterセクションの直後にテキストを追加");
  await page.keyboard.press("Control+Enter");
  await expect(blocks).toHaveCount(5);
  await expect(textOf(2)).toBeFocused();
  await expect(section.getByTestId("text-block")).toHaveCount(1);
});

test("an empty text that ends a nested section stays in it on Ctrl+Enter, and the left arrow key takes it out", async ({ page }) => {
  const n = notebook(page);
  const key = guidesOf(page).filter({ hasText: "CtrlEnter" });
  await n.title.click();
  for (const name of ["外", "内"]) {
    await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
    await expect(n.memo.getByTestId("embed-block")).toHaveCount(name === "外" ? 1 : 2);
    await expect(n.memo.getByTestId("embed-block").last().getByTestId("editable-text")).toBeFocused();
    await expect(key).toHaveCount(0);
    await page.keyboard.type(name);
    await expect(key).toHaveText("CtrlEnter直後にテキストを追加");
  }
  const outer = n.memo.getByTestId("embed-block").first();
  const inner = outer.getByTestId("embed-block").first();
  const counts = async () => [await inner.getByTestId("text-block").count(), await outer.getByTestId("text-block").count(), await n.memo.getByTestId("text-block").count()];
  await page.keyboard.press("Control+Enter");
  await expect.poll(counts).toEqual([2, 3, 5]);
  await expect(inner.getByTestId("editable-text").last()).toBeFocused();
  // A draft just cleared counts as empty.
  await page.keyboard.type("字");
  await expect(key).toHaveText("CtrlEnter直後にテキストを追加");
  await page.keyboard.press("Backspace");
  await expect(key).toHaveCount(0);
  await page.keyboard.press("Control+Enter");
  // By way of a new section beside the inner one.
  await page.keyboard.press("ArrowLeft");
  await expect(outer.getByTestId("embed-block")).toHaveCount(2);
  await expect.poll(counts).toEqual([1, 3, 5]);
  await expect(n.memo.locator("[data-testid=editable-text]:focus")).toHaveCount(1);
  await page.keyboard.press("ArrowLeft");
  await expect(outer.getByTestId("embed-block")).toHaveCount(1);
  await expect.poll(counts).toEqual([1, 3, 5]);
  await expect(outer.getByTestId("editable-text").last()).toBeFocused();
  await page.keyboard.type("外の続き");
  await outer.getByTestId("editable-text").last().blur();
  await expect(n.memo.locator('[data-status="pending"]')).toHaveCount(0);
  await expect(page.getByTestId("operation-rejected")).toHaveCount(0);
  await page.reload();
  await expect.poll(counts, samplesStored).toEqual([1, 3, 5]);
  await expectText(outer.getByTestId("editable-text").last(), /^外の続き$/);
});

test("the line of where Ctrl+Enter adds a text starts at the rail of the section it goes into", async ({ page }) => {
  const n = notebook(page);
  const line = page.getByTestId("insertion-line");
  const sections = n.memo.getByTestId("embed-block");
  await n.title.click();
  for (const [index, name] of ["外", "内"].entries()) {
    await addAfterOf(page).getByRole("button", { name: "直後にセクションを追加" }).click();
    await expect(sections).toHaveCount(index + 1);
    await expect(sections.last().getByTestId("editable-text")).toBeFocused();
    await page.keyboard.type(name);
    await expect(sections.last()).toContainText(name);
  }
  const railOf = (index: number) => sections.nth(index).locator("> [data-testid=rail]");
  const startOf = async (part: ReturnType<Page["locator"]>) => (await part.boundingBox())!.x;
  const expectFrom = async (start: ReturnType<Page["locator"]>) => {
    await page.keyboard.down("Control");
    await expect(line).toBeVisible();
    expect(Math.abs(await startOf(line) - await startOf(start))).toBeLessThan(1);
    await page.keyboard.up("Control");
    await expect(line).toHaveCount(0);
  };
  await expectFrom(railOf(1));
  await railOf(1).click();
  await expectFrom(railOf(0));
  await railOf(0).click();
  await expectFrom(n.title);
});

test("Ctrl+Enter adds nothing after an empty text, nor after the section that has only it, also from its toolbar", async ({ page }) => {
  const n = notebook(page);
  const blocks = n.memo.getByTestId("text-block");
  const focused = n.memo.locator("[data-testid=editable-text]:focus");
  const expectNothing = async (count: number) => {
    await expect(blocks).toHaveCount(count);
    await expect(focused).not.toHaveText(/./);
    await expect(guidesOf(page).filter({ hasText: "改行" })).toHaveCount(1);
    await expect(guidesOf(page).filter({ hasText: "CtrlEnter" })).toHaveCount(0);
    await page.keyboard.press("Control+Enter");
    await page.keyboard.press("Control+.");
    await expect(toolbarsOf(page, "ブロック").above).toBeFocused();
    await page.keyboard.press("Control+Enter");
    await page.keyboard.press("Escape");
    await expect(focused).toHaveCount(1);
    await expect(blocks).toHaveCount(count);
  };
  await n.title.click();
  await page.keyboard.press("Control+Enter");
  await expectNothing(3);
  await page.keyboard.press("ArrowRight");
  await expect(n.memo.getByTestId("embed-block")).toHaveCount(1);
  await expectNothing(3);
  // Written in, it adds as in any text, before the draft is sent too.
  await page.keyboard.type("節");
  await page.keyboard.press("Control+Enter");
  await expect(blocks).toHaveCount(4);
});

test("holding Ctrl in an empty text shows the arrow keys that take it in or out of a section now", async ({ page }) => {
  const n = notebook(page);
  const sections = n.memo.getByTestId("embed-block");
  const hints = page.getByTestId("nesting-key-hint");
  await n.title.click();
  await page.keyboard.down("Control");
  await expect(page.getByTestId("next-key-hint")).toBeVisible();
  await expect(hints).toHaveCount(0);
  await page.keyboard.up("Control");
  await page.keyboard.press("Control+Enter");
  await expect(n.memo.locator("[data-testid=editable-text]:focus")).not.toHaveText(/./);
  await expect(hints).toHaveCount(0);
  await page.keyboard.down("Control");
  await expect(hints).toHaveText(["→"]);
  // With Ctrl still held.
  await page.keyboard.press("ArrowRight");
  await expect(sections).toHaveCount(1);
  await expect(hints).toHaveText(["←"]);
  await page.keyboard.up("Control");
  await page.keyboard.type("節");
  await page.keyboard.press("Control+Enter");
  await expect(sections.getByTestId("text-block")).toHaveCount(2);
  await page.keyboard.down("Control");
  await expect(hints).toHaveText(["←", "→"]);
  // In the toolbar the keys choose an item.
  await page.keyboard.press(".");
  await expect(toolbarsOf(page, "ブロック").above).toBeFocused();
  await expect(hints).toHaveCount(0);
  await page.keyboard.up("Control");
});

test("Tab goes from text to text, past the rails and the toolbars", async ({ page }) => {
  const n = notebook(page);
  await addAtEnd(page, n.memo, "セクション");
  const section = n.memo.getByTestId("embed-block").getByTestId("editable-text");
  await expect(section).toBeFocused();
  for (const text of [n.editor, n.title]) {
    await page.keyboard.press("Shift+Tab");
    await expect(text).toBeFocused();
  }
  for (const text of [n.editor, section]) {
    await page.keyboard.press("Tab");
    await expect(text).toBeFocused();
  }
});

const guidesOf = (page: Page) => page.getByRole("region", { name: "操作ガイド" }).getByRole("listitem");

test("the guides tell what the keys do at the caret, and follow the focus into a toolbar", async ({ page }) => {
  const n = notebook(page);
  const guides = guidesOf(page);
  await n.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await expect(guides).toHaveText(["Ctrl.ブロックの操作へ", "CtrlEnter直後にテキストを追加", "Tab次の項目へ", "ShiftTab前の項目へ", "Enter改行", "Shift←→選択して操作を開く"]);

  // The text is under the pointer, and no longer edited.
  await page.keyboard.press("Control+.");
  await expect(guides).toHaveText(["Ctrl.元の位置に戻る", "CtrlEnter直後にテキストを追加", "Tab元の位置に戻る", "ShiftTab元の位置に戻る", "Esc元の位置に戻る", "←→項目を選ぶ", "↑↓上下のツールバーを切り替え", "Enter/Space選んだ項目を実行", "クリック編集する"]);

  await page.keyboard.press("Escape");
  await selectText(n.editor, "Event");
  await expect(guides).toHaveText(["Ctrl.選択範囲の操作へ", "CtrlEnter直後にテキストを追加", "Tab次の項目へ", "ShiftTab前の項目へ", "Enter改行"]);
});

/** Until `page.clock.resume()`, time passes in the page only as the test lets it. */
const stopClock = async (page: Page) => {
  await page.clock.install();
  // A time ahead of the page's own, as the clock cannot go back.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
};

test("holding Ctrl marks the toolbar that Ctrl+. leads into, and pressing another key right after it does not", async ({ page }) => {
  const n = notebook(page);
  const hint = page.getByTestId("next-key-hint");
  await n.editor.click();
  await stopClock(page);
  await page.keyboard.down("Control");
  await page.keyboard.press("c");
  // Longer than Ctrl has to be held.
  await page.clock.runFor(800);
  await expect(hint).toHaveCount(0);
  await page.keyboard.up("Control");
  await page.clock.resume();

  await page.keyboard.down("Control");
  await expect(page.getByRole("toolbar", { name: "ブロックの操作" }).getByTestId("next-key-hint")).toBeVisible();
  await page.keyboard.up("Control");
  await expect(hint).toHaveCount(0);

  await selectText(n.editor, "Event");
  await page.keyboard.down("Control");
  await expect(hint).toHaveCount(1);
  await expect(menuOf(page).getByTestId("next-key-hint")).toBeVisible();
  await page.keyboard.up("Control");
});

test("holding Ctrl in the last popover marks the caret that Ctrl+. leads back to", async ({ page }) => {
  const n = notebook(page);
  const [back, next] = [page.getByTestId("return-key-hint"), page.getByTestId("next-key-hint")];
  await n.editor.click();
  await select(n.editor, 20);
  const caret = await page.evaluate(() => {
    const { x, y } = document.getSelection()!.getRangeAt(0).getBoundingClientRect();
    return { x, y };
  });
  await page.keyboard.press("Control+.");
  await expect(page.getByRole("toolbar", { name: "ブロックの操作" })).toBeFocused();
  await expect(back).toHaveCount(0);
  await page.keyboard.down("Control");
  await expect(back.locator("kbd")).toBeVisible();
  await expect(next).toHaveCount(0);
  const place = await back.evaluate((element) => {
    const { x, y } = element.getBoundingClientRect();
    return { x, y };
  });
  expect(Math.abs(place.x - caret.x)).toBeLessThan(1);
  expect(Math.abs(place.y - caret.y)).toBeLessThan(1);
  await page.keyboard.press(".");
  await expect(n.editor).toBeFocused();
  await expect(back).toHaveCount(0);
  await expect(next).toHaveCount(1);
  await page.keyboard.up("Control");
});

test("the guides tell of a press on the text under the pointer, until it is the one edited", async ({ page }) => {
  const n = notebook(page);
  const press = guidesOf(page).filter({ hasText: "クリック" });
  await n.title.click();
  await expect(guidesOf(page).filter({ hasText: /^Enter/ })).toHaveCount(1);
  await expect(press).toHaveCount(0);
  await n.editor.hover();
  await expect(press).toHaveText("クリック編集する");
  await n.editor.click();
  await expect(press).toHaveCount(0);
});

test("the guides tell of Backspace only in an empty text", async ({ page }) => {
  const n = notebook(page);
  const remove = guidesOf(page).filter({ hasText: "Backspace" });
  await n.title.click();
  await expect(remove).toHaveCount(0);
  await addAfterOf(page).getByRole("button", { name: "直後にテキストを追加" }).click();
  await expect(remove).toHaveText("Backspace空のブロックを削除");
  await page.keyboard.type("字");
  await expect(remove).toHaveCount(0);
});

test("the end of a text scrolls clear of the list of guides", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 400 });
  const n = notebook(page);
  await n.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  for (let line = 0; line < 12; line++) await page.keyboard.press("Enter");
  // By the thumb, pulled to the end.
  const thumb = page.getByRole("main").locator("[data-scroll-thumb]");
  await thumb.hover();
  await page.mouse.down();
  await page.mouse.move(990, 390);
  await page.mouse.up();
  const bottomOf = async () => (await n.memo.boundingBox().then((box) => box!.y + box!.height));
  const list = await page.getByRole("region", { name: "操作ガイド" }).boundingBox();
  await expect.poll(bottomOf).toBeLessThanOrEqual(Math.max(list!.y, 200) + 1);
});

const tipOf = (page: Page) => page.getByRole("tooltip", { name: "注釈の表示" });

test("holding Ctrl with the caret in or at an end of an annotation shows its tooltip until Ctrl is let go", async ({ page }) => {
  const n = notebook(page);
  await n.editor.click();
  // The annotation is 「Event Sourcing」 at the start of the text.
  for (const at of [0, 3, 14]) {
    await select(n.editor, at);
    await page.keyboard.down("Control");
    await expect(tipOf(page)).toBeVisible();
    await expect(tipOf(page).getByTestId("next-key-hint")).toBeVisible();
    await expect(n.editor).toBeFocused();
    await page.keyboard.up("Control");
    await expect(tipOf(page)).toHaveCount(0);
  }
  await select(n.editor, 3);
  // No time passes, so it waits for none, unlike the key at a toolbar.
  await stopClock(page);
  await page.keyboard.down("Control");
  await expect(tipOf(page)).toBeVisible();
  await page.keyboard.press("c");
  await expect(tipOf(page)).toHaveCount(0);
  await page.keyboard.up("Control");
  await page.clock.resume();

  await select(n.editor, 15);
  await page.keyboard.down("Control");
  await expect(page.getByRole("toolbar", { name: "ブロックの操作" }).getByTestId("next-key-hint")).toBeVisible();
  await expect(tipOf(page)).toHaveCount(0);
  await page.keyboard.up("Control");
});

test("Ctrl+. leads from an annotated text just typed in into its tooltip, then on to the block, and Escape back to the caret", async ({ page }) => {
  const n = notebook(page);
  await n.editor.click();
  await select(n.editor, 5);
  await expect(guidesOf(page).first()).toHaveText("Ctrl.注釈の表示へ");
  await page.keyboard.type("s");
  await page.keyboard.press("Control+.");
  await expect(tipOf(page).locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(n.editor).toBeFocused();
  await expect(tipOf(page)).toHaveCount(0);
  await page.keyboard.type("!");
  await expectText(n.editor, /^Events! Sourcing/);

  await page.keyboard.press("Control+.");
  await expect(tipOf(page).locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Control+.");
  await expect(page.getByRole("toolbar", { name: "ブロックの操作" })).toBeFocused();
  await expect(tipOf(page)).toHaveCount(0);
  await expect(guidesOf(page).first()).toHaveText("Ctrl.元の位置に戻る");
  await page.keyboard.press("Control+.");
  await expect(n.editor).toBeFocused();
  await page.keyboard.type("?");
  await expectText(n.editor, /^Events!\? Sourcing/);
});

test("an annotation is removed by the keyboard alone, which leaves the caret in the text", async ({ page }) => {
  const n = notebook(page);
  await n.editor.click();
  await select(n.editor, 5);
  await page.keyboard.press("Control+.");
  const remove = tipOf(page).getByRole("button", { name: "注釈を削除" });
  await expect(tipOf(page).locator(":focus")).toHaveCount(1);
  for (let count = 0; count < 5 && !(await remove.evaluate((element) => element === document.activeElement)); count++) {
    await page.keyboard.press("Tab");
  }
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(n.editor.locator("[aria-expanded]")).toHaveCount(0);
  await expect(n.editor).toBeFocused();
  await page.keyboard.type("!");
  await expectText(n.editor, /^Event! Sourcing/);
});

test("while a memo is read, Tab goes from text to text, and the arrow keys along the annotations of one", async ({ page }) => {
  const n = notebook(page);
  await annotate(page, n.editor, "コマンド");
  await n.panel.getByRole("button", { name: "「コマンド」を登録" }).click();
  await expect(n.editor.locator("[aria-expanded]")).toHaveCount(2);
  await expect(n.editor.locator('[data-state="pending"]')).toHaveCount(0);
  await page.getByRole("button", { name: "メモ帳の編集を終える" }).click();
  await expect(n.editor).toHaveAttribute("contenteditable", "false");

  await n.title.focus();
  await page.keyboard.press("Tab");
  await expect(n.editor).toBeFocused();
  await expect(tipOf(page)).toHaveCount(0);
  const chosen = n.editor.locator("[data-summoned]");
  for (const [key, text] of [["ArrowRight", "Event Sourcing"], ["ArrowRight", "コマンド"], ["ArrowRight", "コマンド"], ["ArrowLeft", "Event Sourcing"]] as const) {
    await page.keyboard.press(key);
    await expect(chosen).toHaveText(text);
    await expect(tipOf(page)).toHaveCount(1);
    await expect(tipOf(page)).toContainText(text);
  }
  await expect(guidesOf(page).filter({ hasText: "注釈" })).toHaveText(["Ctrl.注釈の表示へ", "Esc注釈の表示を閉じる", "←→注釈を選ぶ"]);

  await page.keyboard.press("Control+.");
  await expect(tipOf(page).locator(":focus")).toHaveCount(1);
  await page.keyboard.down("Control");
  const back = page.getByTestId("return-key-hint");
  await expect(back.locator("kbd")).toBeVisible();
  const [place, mark] = await Promise.all([back, chosen].map((each) => each.evaluate((element) => {
    const { x, y, width } = element.getBoundingClientRect();
    return { x, y, width };
  })));
  expect(Math.abs(place!.x - (mark!.x + mark!.width / 2))).toBeLessThan(1);
  expect(Math.abs(place!.y - mark!.y)).toBeLessThan(1);
  await page.keyboard.up("Control");
  await page.keyboard.press("Escape");
  await expect(n.editor).toBeFocused();
  await expect(chosen).toHaveText("Event Sourcing");
  await page.keyboard.press("Escape");
  await expect(tipOf(page)).toHaveCount(0);
  await expect(n.editor).toBeFocused();

  await page.keyboard.press("ArrowRight");
  await expect(tipOf(page)).toHaveCount(1);
  await page.keyboard.press("Shift+Tab");
  await expect(n.title).toBeFocused();
  await expect(tipOf(page)).toHaveCount(0);
});
