import { expect, type Page } from "@playwright/test";

import { signIn } from "./signIn";
import { samplesStored, test } from "./test";
import { annotate, expectText, selectText, toolbarsOf } from "./text";

test.use({ actionTimeout: 10_000 });

type Tree = (string | Tree)[];

/** The outermost body: a text by its first characters, and a section as an array of what is in it. */
const treeOf = (page: Page): Promise<Tree> => page.locator("[data-body-root]").first().evaluate((root) => {
  const read = (element: Element): Tree => [...element.querySelectorAll("[data-testid=text-block], [data-testid=embed-block]")]
    .filter((each) => each.parentElement?.closest("[data-testid=embed-block], [data-body-root]") === element)
    .map((each) => (each.getAttribute("data-testid") === "embed-block"
      ? read(each)
      : (each.querySelector("[data-testid=editable-text]")?.textContent ?? "").slice(0, 2)));
  return read(root);
});

const expectTree = (page: Page, tree: Tree) => expect.poll(() => treeOf(page)).toEqual(tree);

const textIn = (page: Page, text: string) => page.getByRole("article", { name: "メモ" }).getByTestId("editable-text").filter({ hasText: text });
const sectionOf = (page: Page, text: string) => page.getByTestId("embed-block").filter({ has: page.getByTestId("editable-text").filter({ hasText: text }) }).last();
const railOf = (page: Page, text: string) => sectionOf(page, text).locator("> [data-testid=rail]");
const press = (page: Page, of: "ブロック" | "セクション", name: string) =>
  toolbarsOf(page, of).group.getByRole("button", { name, exact: true }).click();

/** A memo of a heading, a text, a section of two texts, and a text. */
test.beforeEach(async ({ page }) => {
  await signIn(page, crypto.randomUUID());
  const memo = page.getByRole("article", { name: "メモ" });
  const memos = page.getByRole("region", { name: "メモ" });
  await expect(memo.getByTestId("editable-text").first()).toBeEditable(samplesStored);
  await memos.getByRole("button", { name: "新しいメモ" }).click();
  await expect(memos.getByRole("button", { name: "無題のメモ" })).toHaveAttribute("aria-current", "true");
  await expect(memo.getByTestId("editable-text")).toHaveCount(1);
  await memo.getByTestId("editable-text").click();
  await page.keyboard.type("題題");
  await press(page, "ブロック", "見出し");
  const add = async (what: string, text: string) => {
    await press(page, "ブロック", `直後に${what}を追加`);
    await expect.poll(() => memo.locator("[data-testid=editable-text]:focus").evaluateAll((all) => all.map((each) => each.textContent))).toEqual([""]);
    await page.keyboard.type(text);
  };
  await add("テキスト", "いい");
  await add("テキスト", "にに");
  await textIn(page, "いい").click();
  await add("セクション", "ろろ");
  await add("テキスト", "はは");
  await expectTree(page, ["題題", "いい", ["ろろ", "はは"], "にに"]);
});

test.afterEach(async ({ page }) => {
  await expect(page.getByTestId("operation-rejected")).toHaveCount(0);
});

const guideOf = (page: Page, text: string) =>
  page.getByRole("region", { name: "操作ガイド" }).getByRole("listitem").filter({ hasText: text });

const markOf = (page: Page, text: string) => textIn(page, text).locator("[aria-expanded]");

test("a text with an annotation goes in and out of sections by the buttons, and stays there", async ({ page }) => {
  await annotate(page, textIn(page, "にに"), "にに");
  await page.getByRole("button", { name: "「にに」を登録" }).click();
  await expect(markOf(page, "にに")).toHaveCount(1);
  await textIn(page, "にに").click();

  await press(page, "ブロック", "字下げ");
  await expectTree(page, ["題題", "いい", ["ろろ", "はは"], ["にに"]]);
  await expect(textIn(page, "にに")).toBeFocused();
  await press(page, "ブロック", "字下げ");
  await expectTree(page, ["題題", "いい", ["ろろ", "はは", "にに"]]);
  await expect(textIn(page, "にに")).toBeFocused();
  await expect(markOf(page, "にに")).toHaveCount(1);

  await page.reload();
  await page.getByRole("region", { name: "メモ" }).getByRole("button", { name: "題題" }).click(samplesStored);
  await expect(textIn(page, "にに")).toBeEditable(samplesStored);
  await expectTree(page, ["題題", "いい", ["ろろ", "はは", "にに"]]);
  await expect(markOf(page, "にに")).toHaveCount(1);
  await textIn(page, "にに").click();
  await press(page, "ブロック", "字上げ");
  await expectTree(page, ["題題", "いい", ["ろろ", "はは"], ["にに"]]);
  await press(page, "ブロック", "字上げ");
  await expectTree(page, ["題題", "いい", ["ろろ", "はは"], "にに"]);
});

test("up and down go through each place, with the focus where it was", async ({ page }) => {
  await textIn(page, "いい").click();
  await press(page, "ブロック", "下へ移動");
  await expectTree(page, ["題題", ["いい", "ろろ", "はは"], "にに"]);
  await expect(textIn(page, "いい")).toBeFocused();
  // By the keyboard the focus stays on the button.
  const down = toolbarsOf(page, "ブロック").group.getByRole("button", { name: "下へ移動" });
  await down.focus();
  await page.keyboard.press("Enter");
  await expectTree(page, ["題題", ["ろろ", "いい", "はは"], "にに"]);
  await expect(down).toBeFocused();
  await page.keyboard.press("Enter");
  await expectTree(page, ["題題", ["ろろ", "はは", "いい"], "にに"]);
  await expect(down).toBeFocused();
  await page.keyboard.press("Enter");
  await expectTree(page, ["題題", ["ろろ", "はは"], "いい", "にに"]);
  await expect(down).toBeFocused();

  await railOf(page, "ろろ").click();
  await press(page, "セクション", "下へ移動");
  await expectTree(page, ["題題", "いい", ["ろろ", "はは"], "にに"]);
  await expect(sectionOf(page, "ろろ")).toBeFocused();
});

test("a picked up block goes to where a button is pressed", async ({ page }) => {
  await textIn(page, "にに").click();
  await press(page, "ブロック", "移動先を選ぶ");
  await expect(page.locator("[data-picked]")).toHaveCount(1);
  await textIn(page, "ろろ").click();
  await press(page, "ブロック", "直前に移動");
  await expectTree(page, ["題題", "いい", ["にに", "ろろ", "はは"]]);
  await expect(page.locator("[data-picked]")).toHaveCount(0);

  await railOf(page, "ろろ").click();
  await press(page, "セクション", "移動先を選ぶ");
  await textIn(page, "はは").click();
  await expect(toolbarsOf(page, "ブロック").group.getByRole("button", { name: "直後に移動" })).toHaveCount(0);
  await textIn(page, "題題").click();
  await press(page, "ブロック", "直後に移動");
  await expectTree(page, ["題題", ["にに", "ろろ", "はは"], "いい"]);
});

test("a block that is cut moves after the one it is pasted in, unless something was copied since", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await textIn(page, "いい").click();
  await expect(guideOf(page, "ブロックを切り取る")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+x");
  await expect(page.locator("[data-picked]")).toHaveCount(1);
  await textIn(page, "ろろ").click();
  await expect(guideOf(page, "切り取ったブロックを直後に移動")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+v");
  await expectTree(page, ["題題", ["ろろ", "いい", "はは"], "にに"]);
  await expect(textIn(page, "いい")).toBeFocused();
  await expect(page.locator("[data-picked]")).toHaveCount(0);

  await railOf(page, "ろろ").click();
  await page.keyboard.press("ControlOrMeta+x");
  // A section does not go into itself.
  await textIn(page, "はは").click();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(page.locator("[data-picked]")).toHaveCount(1);
  await textIn(page, "にに").click();
  await page.keyboard.press("ControlOrMeta+v");
  await expectTree(page, ["題題", "にに", ["ろろ", "いい", "はは"]]);
  await expect(sectionOf(page, "ろろ")).toBeFocused();

  await textIn(page, "にに").click();
  await page.keyboard.press("ControlOrMeta+x");
  await selectText(textIn(page, "はは"), "は");
  await page.keyboard.press("ControlOrMeta+c");
  await expect(page.locator("[data-picked]")).toHaveCount(0);
  await textIn(page, "題題").click();
  await page.keyboard.press("End");
  await page.keyboard.press("ControlOrMeta+v");
  await expectText(textIn(page, "題題"), /^題題は$/);
  await expectTree(page, ["題題", "にに", ["ろろ", "いい", "はは"]]);
});
