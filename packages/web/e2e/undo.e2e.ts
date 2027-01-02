import { expect, type Page } from "@playwright/test";

import { signIn } from "./signIn";
import { samplesStored, test } from "./test";
import { addAtEnd, annotate, expectText, select, selectText, textOf, toolbarsOf } from "./text";

test.use({ actionTimeout: 10_000 });

const partsOf = (page: Page) => {
  const memo = page.getByRole("article", { name: "メモ" });
  const side = page.getByRole("complementary", { name: "サイド" });
  return {
    memos: page.getByRole("region", { name: "メモ" }),
    topics: page.getByRole("region", { name: "トピック" }),
    memo,
    first: memo.getByTestId("editable-text").first(),
    texts: memo.getByTestId("editable-text"),
    sections: memo.getByTestId("embed-block"),
    detail: side.getByRole("article", { name: "参照先の詳細" }),
    panel: page.getByRole("group", { name: "注釈" }),
    guides: page.getByRole("region", { name: "操作ガイド" }),
  };
};

const undoKey = "ControlOrMeta+z";
const redoKey = "ControlOrMeta+Shift+z";

const planOf = (page: Page) => page.getByRole("region", { name: "適用前の確認" });

/** One operation, confirmed. */
const go = async (page: Page, key: string) => {
  await page.keyboard.press(key);
  await expect(planOf(page)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(planOf(page)).toHaveCount(0);
};

const undo = (page: Page) => go(page, undoKey);
const redo = (page: Page) => go(page, redoKey);

const caretOf = (page: Page) => page.evaluate(() => {
  const selection = document.getSelection();
  const editor = document.activeElement?.closest("[data-testid=editable-text]");
  if (!editor || !selection?.anchorNode) return undefined;
  const range = document.createRange();
  range.setStart(editor, 0);
  range.setEnd(selection.anchorNode, selection.anchorOffset);
  return range.toString();
});

/** In a memo of its own, empty and with the caret in it. */
test.beforeEach(async ({ page }) => {
  await signIn(page, crypto.randomUUID());
  const { memos, memo, first } = partsOf(page);
  await expect(first).toBeVisible(samplesStored);
  await expect(first).toBeEditable();
  await memos.getByRole("button", { name: "新しいメモ" }).click();
  await expect(memos.getByRole("button", { name: "無題のメモ" })).toHaveAttribute("aria-current", "true");
  await expect(memo.getByTestId("editable-text")).toHaveCount(1);
  await first.click();
});

/** Typed, and committed by the pause after it. */
const type = async (page: Page, text: string) => {
  await page.keyboard.type(text);
  await page.waitForTimeout(900);
};

test("a draft goes and comes back, with the caret where it changed", async ({ page }) => {
  const { first, guides } = partsOf(page);
  await type(page, "one");
  await page.keyboard.type(" two");
  await expect(guides).toContainText("元に戻す");
  await undo(page);
  await expectText(first, /^one$/);
  await expect.poll(() => caretOf(page)).toBe("one");
  await undo(page);
  await expectText(first, /^$/);
  await redo(page);
  await go(page, "Control+y");
  await expectText(first, /^one two$/);
  await expect.poll(() => caretOf(page)).toBe("one two");
  await select(first, 3, 7);
  await page.keyboard.type("!");
  await undo(page);
  await expectText(first, /^one two$/);
  await expect(guides).toContainText("やり直す");
  // A draft leaves nothing to redo.
  await page.keyboard.type("?");
  await page.keyboard.press(redoKey);
  await expectText(first, /^one two\?$/);
});

test("leaves a composition alone", async ({ page }) => {
  const { first } = partsOf(page);
  await type(page, "a");
  const client = await page.context().newCDPSession(page);
  await client.send("Input.imeSetComposition", { text: "にほ", selectionStart: 2, selectionEnd: 2 });
  await first.evaluate((element) => element.dispatchEvent(
    new KeyboardEvent("keydown", { key: "z", ctrlKey: true, isComposing: true, bubbles: true, cancelable: true }),
  ));
  await expect.poll(() => textOf(first)).toBe("aにほ");
  await client.send("Input.insertText", { text: "日本" });
  await expectText(first, /^a日本$/);
  await undo(page);
  await expectText(first, /^a$/);
});

test("takes back in the memo what was done in it, and in the details what was done there", async ({ page }) => {
  const { first, panel, topics, detail } = partsOf(page);
  await type(page, "apple pie");
  await annotate(page, first, "apple");
  await panel.getByRole("button", { name: "「apple」を登録" }).click();
  await topics.getByRole("button", { name: "apple", exact: true }).click();
  await detail.getByRole("button", { name: "参照先を編集" }).click();
  await detail.getByTestId("editable-text").first().click();
  await type(page, "a fruit");
  await first.click();
  await undo(page);
  // Something was written in the topic, so only the annotation goes.
  await expect(topics.getByRole("button", { name: "apple", exact: true })).toBeVisible();
  await expectText(detail.getByTestId("editable-text").first(), /^a fruit$/);
  await expect(detail.getByText("なし").first()).toBeVisible();
  await detail.getByTestId("editable-text").first().click();
  await undo(page);
  await expectText(detail.getByTestId("editable-text").first(), /^$/);
  await expectText(first, /^apple pie$/);
});

test("leaves an input field its own undo", async ({ page }) => {
  const { first, panel } = partsOf(page);
  await type(page, "apple pie");
  await annotate(page, first, "apple");
  const field = panel.getByRole("textbox").or(panel.getByRole("combobox")).or(panel.getByRole("searchbox")).first();
  await field.fill("");
  await field.pressSequentially("xyz");
  await page.keyboard.press(undoKey);
  await expect(field).not.toHaveValue("xyz");
  await expectText(first, /^apple pie$/);
});

test("takes back and does again what was done before the page was loaded again", async ({ page }) => {
  const { first, panel, sections, memo, memos } = partsOf(page);
  await type(page, "apple pie");
  await annotate(page, first, "apple");
  await panel.getByRole("button", { name: "「apple」を登録" }).click();
  await addAtEnd(page, memo, "セクション");
  await type(page, "in it");
  await expect(sections).toHaveCount(1);
  await sections.click({ position: { x: 3, y: 3 } });
  await toolbarsOf(page, "セクション").above.getByRole("button", { name: "セクションを外す" }).click();
  await expect(sections).toHaveCount(0);
  await page.waitForTimeout(500);
  await page.reload();
  await memos.getByRole("button", { name: "apple pie" }).click();
  await expectText(first, /^apple pie$/);
  await expect(first).toBeEditable();
  await first.click();
  const guides = partsOf(page).guides;
  const step = async (take: typeof undo, guide: string) => {
    await expect(guides).toContainText(guide);
    await take(page);
  };
  await step(undo, "元に戻す");
  await expect(sections).toHaveCount(1);
  await expectText(sections.getByTestId("editable-text"), /^in it$/);
  await step(undo, "元に戻す");
  await expectText(sections.getByTestId("editable-text"), /^$/);
  await step(undo, "元に戻す");
  await expect(sections).toHaveCount(0);
  await step(undo, "元に戻す");
  await step(undo, "元に戻す");
  await expectText(first, /^$/);
  await expect(guides).not.toContainText("元に戻す");
  for (let count = 0; count < 4; count++) await step(redo, "やり直す");
  await expectText(sections.getByTestId("editable-text"), /^in it$/);
  await expectText(first, /^apple pie$/);
  await step(redo, "やり直す");
  await expect(sections).toHaveCount(0);

  const kept = () => page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith("memo.undo:")).length);
  expect(await kept()).toBeGreaterThan(0);
  await page.getByRole("button", { name: /アカウント/ }).first().click();
  await page.getByRole("button", { name: "サインアウト" }).click();
  await expect(page.getByRole("textbox", { name: "名前" })).toBeVisible();
  await expect.poll(kept).toBe(0);
});

test("works while the text is only read, and not while a past body is shown", async ({ page }) => {
  const { first, memo, guides } = partsOf(page);
  await type(page, "one");
  await page.getByRole("button", { name: "メモ帳の編集を終える" }).first().click();
  await selectText(first, "one");
  await undo(page);
  await expectText(first, /^$/);
  await redo(page);
  await expectText(first, /^one$/);

  await page.getByRole("banner").getByRole("button", { name: "履歴" }).click();
  const list = page.getByRole("main").getByRole("region", { name: "履歴" });
  await list.getByRole("button", { name: /自分/ }).first().click();
  await expect(memo.getByRole("button", { name: "最新に戻る" })).toBeVisible();
  await memo.locator("xpath=ancestor::*[@tabindex][1]").focus();
  await page.keyboard.press(undoKey);
  await expect(planOf(page)).toHaveCount(0);
  await expect(guides).not.toContainText("元に戻す");
  await list.getByRole("button", { name: "最新の状態" }).click();
  await expectText(first, /^one$/);
  await memo.locator("xpath=ancestor::*[@tabindex][1]").focus();
  await undo(page);
  await expectText(first, /^$/);
});

test("takes back what was done in a tooltip, and leaves a text that is not in focus alone", async ({ page }) => {
  const { first, panel, memos } = partsOf(page);
  await type(page, "apple pie");
  await annotate(page, first, "apple");
  await panel.getByRole("button", { name: "「apple」を登録" }).click();
  const mark = first.locator("[data-tip]").first();
  await mark.hover();
  const tip = page.getByRole("tooltip", { name: "注釈の表示" });
  await tip.getByRole("button", { name: "注釈を削除" }).click();
  await expect(mark).toHaveCount(0);
  await undo(page);
  await expect(mark).toHaveCount(1);
  await memos.getByRole("button", { name: "apple pie" }).focus();
  await page.keyboard.press(undoKey);
  await expect(planOf(page)).toHaveCount(0);
  await expect(mark).toHaveCount(1);
  await first.click();
  await undo(page);
  await expect(mark).toHaveCount(0);
  await expectText(first, /^apple pie$/);
});

test("an annotation shows on what is left of its text, takes in nothing typed at its edges, and comes back whole", async ({ page }) => {
  const { first, panel, topics, detail } = partsOf(page);
  await type(page, "go to Kyoto now");
  await annotate(page, first, "Kyoto");
  await panel.getByRole("button", { name: "「Kyoto」を登録" }).click();
  await topics.getByRole("button", { name: "Kyoto", exact: true }).click();
  const mark = first.locator("span[aria-expanded]");
  await expect(mark).toHaveText("Kyoto");

  // The last letter, replaced in one draft, and typed on from after the draft is committed.
  await select(first, 11);
  await page.keyboard.press("Backspace");
  await type(page, "O");
  await expect(mark).toHaveText("Kyot");
  await type(page, "XY");
  await page.keyboard.type("Z");
  await expect.poll(() => caretOf(page)).toBe("go to KyotOXYZ");
  await page.waitForTimeout(900);
  await expectText(first, /^go to KyotOXYZ now$/);
  await expect(mark).toHaveText("Kyot");
  await expect.poll(() => caretOf(page)).toBe("go to KyotOXYZ");

  // The first letter, removed in a draft of its own.
  await select(first, 7);
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(900);
  await expect(mark).toHaveText("yot");
  await type(page, "k");
  await expectText(first, /^go to kyotOXYZ now$/);
  await expect(mark).toHaveText("yot");
  await expect(detail.getByText("「yot」")).toBeVisible();
  await mark.hover();
  await expect(page.getByRole("tooltip", { name: "注釈の表示" })).toContainText("Kyoto");

  // In the middle, it is in.
  await select(first, 8);
  await type(page, "--");
  await expect(mark).toHaveText("y--ot");

  await selectText(first, "y--ot");
  await page.keyboard.press("Delete");
  await page.waitForTimeout(900);
  await expect(mark).toHaveCount(0);
  await expect(detail.getByText("「(表示されていない範囲)」")).toBeVisible();
  await undo(page);
  await expect(mark).toHaveText("y--ot");
  while (await textOf(first) !== "go to Kyoto now") await undo(page);
  await expect(mark).toHaveText("Kyoto");
});

test("what is typed beside an annotation shows out of it before the draft is committed too, also by an input method", async ({ page }) => {
  const { first, panel } = partsOf(page);
  const client = await page.context().newCDPSession(page);
  await type(page, "Kyoto");
  await annotate(page, first, "Kyoto");
  await panel.getByRole("button", { name: "「Kyoto」を登録" }).click();
  const mark = first.locator("span[aria-expanded]");
  await expect(mark).toHaveText("Kyoto");

  /** `steps` are seen right after each, and the last one also once the draft is committed. */
  const draft = async (at: readonly [number, number?], steps: readonly (readonly [() => Promise<unknown>, string, string])[]) => {
    await select(first, ...at);
    for (const [step, text, marked] of steps) {
      await step();
      expect([await textOf(first), await mark.textContent()]).toEqual([text, marked]);
    }
    await page.waitForTimeout(900);
    const [, text, marked] = steps.at(-1)!;
    await expectText(first, new RegExp(`^${text}$`));
    await expect(mark).toHaveText(marked);
  };
  const press = (key: string) => () => page.keyboard.press(key);
  const compose = (text: string) => () =>
    client.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
  const confirm = (text: string) => () => client.send("Input.insertText", { text });

  await draft([5], [[press("X"), "KyotoX", "Kyoto"], [press("Y"), "KyotoXY", "Kyoto"], [press("Backspace"), "KyotoX", "Kyoto"]]);
  // The same as the first letter, which tells its place by the caret alone.
  await draft([0], [[press("K"), "KKyotoX", "Kyoto"]]);
  await draft([6], [[compose("に"), "KKyotoにX", "Kyoto"], [confirm("日"), "KKyoto日X", "Kyoto"]]);
  await draft([1], [[compose("に"), "KにKyoto日X", "Kyoto"], [confirm("本"), "K本Kyoto日X", "Kyoto"]]);
  await draft([6, 7], [[press("O"), "K本KyotO日X", "Kyot"]]);
  await draft([4], [[press("-"), "K本Ky-otO日X", "Ky-ot"]]);
});

test("a plan lets nothing be typed, and gives way to an entry of the history", async ({ page }) => {
  const { first, memo } = partsOf(page);
  await type(page, "one");
  await page.keyboard.type(" two");
  await page.keyboard.press(undoKey);
  await expect(planOf(page)).toContainText("1 件の操作を取り消す");
  await page.keyboard.press(undoKey);
  await expect(planOf(page)).toContainText("2 件の操作を取り消す");
  await page.keyboard.type("!あ ");
  await page.keyboard.press("Backspace");
  await expect(planOf(page)).toContainText("2 件の操作を取り消す");
  await page.keyboard.press("Escape");
  await expectText(first, /^one two$/);
  await expect.poll(() => caretOf(page)).toBe("one two");
  await page.keyboard.press(undoKey);
  await page.keyboard.down("Enter");
  await expect(planOf(page)).toHaveCount(0);
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expectText(first, /^one$/);
  await page.keyboard.press(undoKey);
  await expect(planOf(page)).toBeVisible();
  await page.getByRole("banner").getByRole("button", { name: "履歴" }).click();
  await page.getByRole("main").getByRole("region", { name: "履歴" }).getByRole("button", { name: /自分/ }).first().click();
  await expect(planOf(page)).toHaveCount(0);
  await expect(memo.getByTestId("past-text")).toBeVisible();
});

test("the buttons do in each body what the keys do, with the focus left in it", async ({ page }) => {
  const { first, panel, topics, detail } = partsOf(page);
  const header = page.getByRole("banner");
  const button = (of: typeof header, name: string) => of.getByRole("button", { name, exact: true });
  await expect(button(header, "元に戻す")).toBeDisabled();
  await type(page, "one");
  await expect(button(header, "やり直す")).toBeDisabled();
  // From a draft.
  await page.keyboard.type(" two");
  await button(header, "元に戻す").click();
  await expect(planOf(page).getByRole("button", { name: "1 件の undo を適用" })).toBeVisible();
  await expect(planOf(page).getByTestId("next-hint")).toHaveText(["Ctrl+Z"]);
  await button(header, "元に戻す").click();
  await expect(planOf(page).getByRole("button", { name: "2 件の undo を適用" })).toBeVisible();
  await expect(button(header, "元に戻す")).toBeDisabled();
  await button(header, "やり直す").click();
  await page.keyboard.press("Enter");
  await expectText(first, /^one$/);
  await expect.poll(() => caretOf(page)).toBe("one");
  await button(header, "やり直す").click();
  await planOf(page).getByRole("button", { name: "1 件の redo を適用" }).click();
  await expectText(first, /^one two$/);

  await annotate(page, first, "one");
  await panel.getByRole("button", { name: "「one」を登録" }).click();
  await topics.getByRole("button", { name: "one", exact: true }).click();
  await detail.getByRole("button", { name: "参照先を編集" }).click();
  await detail.getByTestId("editable-text").first().click();
  await type(page, "a number");
  await button(detail, "元に戻す").click();
  await expect(detail.getByRole("heading", { name: "言及されている箇所" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expectText(detail.getByTestId("editable-text").first(), /^$/);
  await expectText(first, /^one two$/);

  // What is not in the body is told in words.
  await detail.getByRole("button", { name: "注釈を削除" }).click();
  await button(detail, "元に戻す").click();
  await expect(planOf(page).getByRole("status")).toContainText("本文の外: 注釈の復元");
  await page.keyboard.press("Enter");
  await expect(detail.getByRole("button", { name: "注釈を削除" })).toBeVisible();
});

test("what an undo does to a text in a section is told on the rail of the section", async ({ page }) => {
  const { first, memo, sections } = partsOf(page);
  await type(page, "one");
  await addAtEnd(page, memo, "セクション");
  await type(page, "in it");
  await sections.getByTestId("editable-text").click();
  await toolbarsOf(page, "ブロック").below.getByRole("button", { name: "直後にテキストを追加" }).click();
  await expect(sections.getByTestId("editable-text")).toHaveCount(2);
  await type(page, "more");
  await page.keyboard.press(undoKey);
  await page.keyboard.press(undoKey);
  const section = planOf(page).getByTestId("planned-section");
  const rails = section.getByTestId("rail");
  await expect(rails).toHaveCount(2);
  await expect(rails.last()).toHaveAttribute("data-change", "removed");
  const [around, changed] = [await rails.first().boundingBox(), await rails.last().boundingBox()];
  expect(changed!.x).toBe(around!.x);
  await page.keyboard.press("Escape");
  await expectText(first, /^one$/);
  await page.keyboard.press(undoKey);
  await page.keyboard.press("Enter");
  await page.keyboard.press(redoKey);
  await expect(planOf(page)).toContainText("1 件の操作を復元する");
});
