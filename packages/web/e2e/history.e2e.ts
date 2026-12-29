import { expect, type Locator, type Page } from "@playwright/test";

import { signIn } from "./signIn";
import { samplesStored, test } from "./test";

/** The column beside the memo, and the button of the memo that opens it. */
const historyOf = (page: Page) => {
  const list = page.getByRole("main").getByRole("region", { name: "履歴" });
  const toggle = page.getByRole("article", { name: "メモ" }).getByRole("button", { name: "履歴" });
  return { toggle, list, entries: list.getByRole("listitem") };
};

const newMemo = async (page: Page) => {
  await signIn(page, crypto.randomUUID());
  const memo = page.getByRole("article", { name: "メモ" });
  await expect(memo.getByTestId("editable-text").first()).toBeEditable(samplesStored);
  await page.getByRole("button", { name: "新しいメモ" }).click();
  await expect(memo.getByTestId("text-block")).toHaveCount(1);
  return memo;
};

const write = async (page: Page, editor: Locator, text: string) => {
  await editor.click();
  await page.keyboard.type(text);
  await editor.blur();
  await expect(editor.locator('[data-status="pending"]')).toHaveCount(0);
};

test("the history of a memo shows an edit once it is opened again, apart from that of its section", async ({ page }) => {
  const memo = await newMemo(page);
  await write(page, memo.getByTestId("editable-text").first(), "買い物");
  const history = historyOf(page);
  await history.toggle.click();
  await expect(history.entries).toHaveText([/自分.*テキスト 1 か所、ブロックの構成$/]);
  await history.toggle.click();
  await expect(history.list).toHaveCount(0);

  await memo.getByRole("button", { name: "テキストを追加" }).click();
  await write(page, memo.getByTestId("editable-text").nth(1), "牛乳");
  await history.toggle.click();
  await expect(history.entries).toHaveText([/テキスト 2 か所/]);
  await history.toggle.click();

  await memo.getByRole("button", { name: "セクションを追加" }).first().click();
  const section = memo.getByTestId("embed-block");
  await write(page, section.getByTestId("editable-text").first(), "卵");
  await section.focus();
  await page.getByRole("toolbar", { name: "ブロックの操作" }).getByRole("button", { name: "履歴" }).click();
  await expect(history.entries).toHaveText([/テキスト 1 か所/]);
  await expect(history.toggle).toHaveAttribute("aria-expanded", "false");
  await history.toggle.click();
  await expect(history.entries.filter({ hasText: "テキスト 2 か所" })).toHaveCount(1);
});

test("the history is a column on the left of the memo, which keeps its width and goes on to the memo opened next", async ({ page }) => {
  const memo = await newMemo(page);
  await write(page, memo.getByTestId("editable-text").first(), "買い物");
  const { toggle, list, entries } = historyOf(page);
  await toggle.click();
  await expect(entries).toHaveCount(1);
  const [left, right] = [(await list.boundingBox())!, (await memo.boundingBox())!];
  expect(left.x + left.width).toBeLessThanOrEqual(right.x);

  await page.getByRole("separator", { name: "履歴の幅" }).press("ArrowRight");
  await expect.poll(async () => (await list.boundingBox())!.width).toBe(left.width + 16);
  await page.getByRole("button", { name: "Learning notes" }).click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(entries.first()).toHaveText(/テキスト [2-9] か所/);
  expect((await list.boundingBox())!.width).toBe(left.width + 16);
  await page.getByRole("main").getByRole("button", { name: "閉じる" }).click();
  await expect(list).toHaveCount(0);
});

test("older entries follow the latest, and a failed read is told in its place until a retry succeeds", async ({ page }) => {
  const answers = [
    { entries: [{ began: 0, ended: 0, changes: [], actor: { kind: "user", id: "後の人" } }], next: { "document:d": 5 } },
    undefined,
    { entries: [{ began: 0, ended: 0, changes: [], actor: { kind: "user", id: "先の人" } }] },
  ];
  const asked: unknown[] = [];
  await newMemo(page);
  await page.route("**/api/history", async (route) => {
    asked.push((route.request().postDataJSON() as { before?: unknown }).before);
    const answer = answers.shift();
    await (answer ? route.fulfill({ json: answer }) : route.fulfill({ status: 500 }));
  });
  const { toggle, list, entries } = historyOf(page);
  await toggle.click();
  await expect(entries).toHaveText([/後の人/]);
  await list.getByRole("button", { name: "以前の履歴を表示" }).click();
  await expect(list.getByRole("alert")).toHaveText(/履歴を読み込めません/);
  await expect(entries).toHaveCount(1);
  await list.getByRole("button", { name: "再読み込み" }).click();
  await expect(entries).toHaveText([/後の人/, /先の人/]);
  await expect(list.getByRole("button")).toHaveCount(0);
  expect(asked).toEqual([undefined, { "document:d": 5 }, { "document:d": 5 }]);
});
