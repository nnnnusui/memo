import { expect, type Locator, type Page } from "@playwright/test";

import { signIn } from "./signIn";
import { samplesStored, test } from "./test";
import { annotate, expectText, pressRail, selectText, toolbarsOf } from "./text";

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

  await pressRail(railOf(page, "ろろ"));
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

  await pressRail(railOf(page, "ろろ"));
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

  await pressRail(railOf(page, "ろろ"));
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

const gripOf = (page: Page, text: string) =>
  page.getByTestId("text-block").filter({ has: page.getByTestId("editable-text").filter({ hasText: text }) }).getByTestId("text-grip");

/** From `grip` to a height on the text `to`, straight down or up unless `x` is given. The button is still down then. */
const drag = async (page: Page, grip: Locator, to: string, part: "upper" | "lower", x?: number) => {
  const from = (await grip.boundingBox())!;
  // Of a rail its line, as the grips of texts reach over the rest of it.
  const across = await grip.getAttribute("data-rail") === null ? from.width / 2 : 2;
  // Where no toolbar of a block beside covers it.
  const y = await grip.evaluate((element, across) => {
    const { left, top, height } = element.getBoundingClientRect();
    return [0.5, 0.15, 0.85].map((part) => top + height * part)
      .find((each) => element.contains(document.elementFromPoint(left + across, each)));
  }, across);
  if (y === undefined) throw new Error("The grip is covered");
  const start = { x: from.x + across, y };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 5);
  await expect(page.getByTestId("sortable-ghost")).toBeVisible();
  // Once more, as a slot that opens on the way moves what is below it.
  for (const _ of [1, 2]) {
    const box = (await textIn(page, to).boundingBox())!;
    await page.mouse.move(x ?? start.x, part === "upper" ? box.y + 4 : box.y + box.height - 4, { steps: 4 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
};

test("texts and sections are dragged into, out of and between sections, and Escape leaves them", async ({ page }) => {
  const slot = page.getByTestId("block-slot");
  const textLeft = (await textIn(page, "いい").boundingBox())!.x + 20;
  await drag(page, gripOf(page, "いい"), "ろろ", "lower", textLeft);
  await expect(slot).toHaveCount(1);
  await expect(page.locator("[data-dragging][data-testid=text-block]")).toHaveCount(1);
  await expect(page.getByTestId("sortable-ghost")).toHaveText("いい");
  await expect(toolbarsOf(page, "ブロック").group).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(slot).toHaveCount(0);
  await page.mouse.up();
  await expectTree(page, ["題題", "いい", ["ろろ", "はは"], "にに"]);

  await drag(page, gripOf(page, "いい"), "ろろ", "lower", textLeft);
  await page.mouse.up();
  await expectTree(page, ["題題", ["ろろ", "いい", "はは"], "にに"]);
  // Straight down from its grip it stays out of the section.
  await drag(page, gripOf(page, "にに"), "ろろ", "upper");
  await page.mouse.up();
  await expectTree(page, ["題題", "にに", ["ろろ", "いい", "はは"]]);
  // At the end of the section, left at the rail, it goes after the section.
  const rail = (await railOf(page, "ろろ").boundingBox())!;
  await drag(page, gripOf(page, "ろろ"), "はは", "lower", rail.x + 2);
  await page.mouse.up();
  await expectTree(page, ["題題", "にに", ["いい", "はは"], "ろろ"]);

  await drag(page, railOf(page, "いい"), "にに", "upper");
  await page.mouse.up();
  await expectTree(page, ["題題", ["いい", "はは"], "にに", "ろろ"]);
  // Nothing goes before the heading.
  await drag(page, gripOf(page, "ろろ"), "題題", "upper");
  await expect(slot).toHaveCount(0);
  await page.mouse.up();
  await expectTree(page, ["題題", ["いい", "はは"], "にに", "ろろ"]);

  // A press without a drag focuses.
  await gripOf(page, "にに").click();
  await expect(textIn(page, "にに")).toBeFocused();
  await pressRail(railOf(page, "いい"));
  await expect(sectionOf(page, "いい")).toBeFocused();
});

test("a text just added moves while nothing is written in it", async ({ page }) => {
  await textIn(page, "いい").click();
  await page.keyboard.press("Control+Enter");
  await expectTree(page, ["題題", "いい", "", ["ろろ", "はは"], "にに"]);
  await press(page, "ブロック", "上へ移動");
  await expectTree(page, ["題題", "", "いい", ["ろろ", "はは"], "にに"]);
  await page.keyboard.press("Control+.");
  const down = toolbarsOf(page, "ブロック").group.getByRole("button", { name: "下へ移動" });
  await down.focus();
  await page.keyboard.press("Enter");
  await expectTree(page, ["題題", "いい", "", ["ろろ", "はは"], "にに"]);
});

test("the page scrolls while something is dragged near its edge", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 260 });
  await textIn(page, "いい").scrollIntoViewIfNeeded();
  await drag(page, gripOf(page, "いい"), "いい", "lower");
  await page.mouse.move((await gripOf(page, "いい").boundingBox())!.x + 4, 250);
  await expect(textIn(page, "にに")).toBeInViewport({ ratio: 1 });
  const last = (await textIn(page, "にに").boundingBox())!;
  await page.mouse.move(last.x + 20, last.y + last.height + 6);
  await page.mouse.up();
  await expectTree(page, ["題題", ["ろろ", "はは"], "にに", "いい"]);
});

test("the slot of a section has a rail of its own, one deeper than that of a text there", async ({ page }) => {
  const slot = page.getByTestId("block-slot");
  const branch = page.getByTestId("slot-branch");
  const leftOf = async (locator: Locator) => Math.round((await locator.boundingBox())!.x);
  // A section of にに, which goes into the one of ろろ.
  await textIn(page, "にに").click();
  await press(page, "ブロック", "字下げ");
  await expectTree(page, ["題題", "いい", ["ろろ", "はは"], ["にに"]]);
  const rail = await leftOf(railOf(page, "ろろ"));
  const textLeft = (await textIn(page, "いい").boundingBox())!.x + 40;
  await drag(page, railOf(page, "にに"), "ろろ", "lower", textLeft);
  await expect(slot).toHaveCount(1);
  expect(await leftOf(branch)).toBe(rail - 10);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await drag(page, railOf(page, "にに"), "いい", "upper");
  expect(await leftOf(branch)).toBe(rail);
  await page.keyboard.press("Escape");
  await page.mouse.up();

  // Straight down, a text in a section stays at its level.
  await drag(page, gripOf(page, "ろろ"), "はは", "lower");
  await page.mouse.up();
  await expectTree(page, ["題題", "いい", ["はは", "ろろ"], ["にに"]]);
  // The grip is pressed up to where its background ends.
  const [grip, icon] = [(await gripOf(page, "ろろ").boundingBox())!, (await gripOf(page, "ろろ").locator("svg").boundingBox())!];
  expect(grip.x + grip.width).toBeCloseTo(icon.x + icon.width, 0);
  // The grip beside its text leaves the line of the rail to be pressed.
  await textIn(page, "ろろ").hover();
  const text = (await textIn(page, "ろろ").boundingBox())!;
  const line = (await railOf(page, "ろろ").boundingBox())!;
  await page.mouse.click(line.x + 2, text.y + text.height / 2);
  await expect(sectionOf(page, "ろろ")).toBeFocused();
});
