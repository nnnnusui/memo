import { expect, test, type Page } from "@playwright/test";

import { annotate, expectText } from "./text";

/** The parts of the notebook page. */
const notebook = (page: Page) => {
  const nav = page.getByRole("navigation", { name: "メモとトピック" });
  const memo = page.getByRole("article", { name: "メモ" });
  const side = page.getByRole("complementary", { name: "サイド" });
  return {
    memos: nav.getByRole("region", { name: "メモ" }),
    topics: nav.getByRole("region", { name: "トピック" }),
    memo,
    // The memo's own body comes first: its heading block, its title, then its text.
    title: memo.locator("[data-testid=text-block][data-heading]").first().getByTestId("editable-text"),
    editor: memo.locator("[data-testid=text-block]:not([data-heading])").first().getByTestId("editable-text"),
    side,
    detail: side.getByRole("article", { name: "参照先の詳細" }),
    panel: page.getByRole("group", { name: "注釈" }),
  };
};

const seeded = /^Event Sourcing では/;

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expectText(notebook(page).editor, seeded);
});

test("the top page opens the sample memo, listing the memos above the topics", async ({ page }) => {
  const n = notebook(page);
  await expectText(n.title, /^Learning notes$/);
  await expect(n.memos.getByRole("button", { name: "Learning notes" })).toHaveAttribute("aria-current", "true");
  await expect(n.topics.getByRole("button", { name: "Event Sourcing", exact: true })).toBeVisible();
  // A memo is not a topic.
  await expect(n.topics.getByRole("button", { name: "Learning notes" })).toHaveCount(0);
});

test("a new memo opens in the middle, named by what its heading says and written in place", async ({ page }) => {
  const n = notebook(page);
  await n.memos.getByRole("button", { name: "新しいメモ" }).click();
  await expectText(n.title, /^$/);
  await expect(n.memos.getByRole("button", { name: "無題のメモ" })).toHaveAttribute("aria-current", "true");

  await n.title.click();
  await page.keyboard.type("買い物");
  await n.title.blur();
  await expect(n.memos.getByRole("button", { name: "買い物" })).toHaveAttribute("aria-current", "true");

  await n.editor.click();
  await page.keyboard.type("牛乳と卵");
  await n.editor.blur();
  await expectText(n.editor, /^牛乳と卵/);

  await n.memos.getByRole("button", { name: "Learning notes" }).click();
  await expectText(n.editor, seeded);
  await n.memos.getByRole("button", { name: "買い物" }).click();
  await expectText(n.editor, /^牛乳と卵/);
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
  await expectText(n.title, /^$/);

  await page.getByRole("button", { name: "関係性マップ" }).click();
  const map = n.side.getByRole("region", { name: "関係性マップ" });
  await map.getByLabel("メモも描く").check();
  const node = map.getByTestId("relation-node").filter({ hasText: "Learning notes" });
  await node.click();
  await expectText(n.title, /^Learning notes$/);
  await expect(map).toBeVisible();
});

test("a section is added to a memo with its heading, named by it, and goes when its embed is removed", async ({ page }) => {
  const n = notebook(page);
  await n.memo.getByRole("button", { name: "区切りを追加" }).last().click();
  const section = n.memo.getByTestId("embed-block");
  await expect(section).toHaveAccessibleName("無題の区切り");
  const heading = section.locator("[data-testid=text-block][data-heading]").getByTestId("editable-text");
  await heading.click();
  await page.keyboard.type("利点");
  await heading.blur();
  await expect(section).toHaveAccessibleName("利点");
  const body = section.locator("[data-testid=text-block]:not([data-heading])").getByTestId("editable-text");
  await body.click();
  await page.keyboard.type("履歴が残る");
  await body.blur();
  await expectText(body, /^履歴が残る$/);
  // Its heading is a text block styled as one, which can be made text again.
  const style = section.getByRole("button", { name: "見出し" });
  await expect(style).toHaveAttribute("aria-pressed", "true");

  await section.getByRole("button", { name: "区切りを外す" }).click();
  await expect(n.memo.getByTestId("embed-block")).toHaveCount(0);
  await expectText(n.editor, seeded);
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
