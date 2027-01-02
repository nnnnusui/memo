import { expect, type Locator, type Page } from "@playwright/test";

import { signIn } from "./signIn";
import { samplesStored, test } from "./test";
import { addAtEnd, annotate, expectText, select, toolbarsOf } from "./text";

/** The column beside the memo, and the button of the header that opens it. `present` is the row before the entries. */
const historyOf = (page: Page) => {
  const list = page.getByRole("main").getByRole("region", { name: "履歴" });
  const toggle = page.getByRole("banner").getByRole("button", { name: "履歴" });
  const present = list.getByRole("button", { name: "最新の状態" });
  return { toggle, list, present, entries: list.getByRole("listitem").filter({ hasNotText: "最新の状態" }) };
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

/** Pressed at its rail, as pressing its text would focus the text. */
const toggleHistoryOf = async (page: Page, section: Locator) => {
  await section.click({ position: { x: 3, y: 3 } });
  await page.getByRole("toolbar", { name: "セクションの操作" }).getByRole("button", { name: "履歴" }).click();
};

test("the open history of a memo and of its section shows each edit, without another request for texts that it has", async ({ page }) => {
  const memo = await newMemo(page);
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/history")) asked.push(request.url());
  });
  const history = historyOf(page);
  await history.toggle.click();
  await expect(history.present).toHaveAttribute("aria-pressed", "true");
  await write(page, memo.getByTestId("editable-text").first(), "買い物");
  await expect(history.entries).toHaveText([/自分.*テキスト 1 か所、ブロックの構成$/]);
  await addAtEnd(page, memo, "テキスト");
  await write(page, memo.getByTestId("editable-text").nth(1), "牛乳");
  await expect(history.entries).toHaveText([/テキスト 2 か所/]);

  await addAtEnd(page, memo, "セクション");
  const section = memo.getByTestId("embed-block");
  await write(page, section.getByTestId("editable-text").first(), "卵");
  await expect(history.entries).toHaveCount(1);
  await toggleHistoryOf(page, section);
  await expect(history.entries).toHaveCount(2);
  await expect(history.list.locator("[data-section]")).toHaveText([/テキスト 1 か所/]);
  await section.getByTestId("editable-text").first().click();
  await toolbarsOf(page, "ブロック").below.getByRole("button", { name: "直後にテキストを追加" }).click();
  await write(page, section.getByTestId("editable-text").nth(1), "パン");
  await expect(history.list.locator("[data-section]")).toHaveText([/テキスト 2 か所/]);

  const before = asked.length;
  await write(page, section.getByTestId("editable-text").nth(1), "焼いた");
  await write(page, memo.getByTestId("editable-text").first(), "明日の");
  expect(asked).toHaveLength(before);

  await history.toggle.click();
  await expect(history.list).toHaveCount(0);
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
  const latest = { entries: [{ began: 1, ended: 1, changes: [], actor: { kind: "user", id: "後の人" } }], next: { "document:d": 5 } };
  const older = { entries: [{ began: 0, ended: 0, changes: [], actor: { kind: "user", id: "先の人" } }] };
  const memo = await newMemo(page);
  await write(page, memo.getByTestId("editable-text").first(), "買い物");
  const asked: unknown[] = [];
  await page.route("**/api/history", async (route) => {
    const { before } = route.request().postDataJSON() as { before?: unknown };
    if (before === undefined) return route.fulfill({ json: latest });
    asked.push(before);
    await (asked.length === 1 ? route.fulfill({ status: 500 }) : route.fulfill({ json: older }));
  });
  const { toggle, list, entries } = historyOf(page);
  await toggle.click();
  await expect(entries).toHaveText([/後の人/]);
  await list.getByRole("button", { name: "以前の履歴を表示" }).click();
  await expect(list.getByRole("alert")).toHaveText(/履歴を読み込めません/);
  await expect(entries).toHaveCount(1);
  await list.getByRole("button", { name: "再読み込み" }).click();
  await expect(entries).toHaveText([/後の人/, /先の人/]);
  await expect(list.getByRole("button", { name: "以前の履歴を表示" })).toHaveCount(0);
  expect(asked).toEqual([{ "document:d": 5 }, { "document:d": 5 }]);
});

/** Has the history tell of an entry for each of `times`, in milliseconds: when it began and ended, or both at once. */
const tellEntries = (page: Page, times: readonly (number | readonly [number, number])[]) => page.route("**/api/history", (route) => route.fulfill({
  json: { entries: times.map((time) => (typeof time === "number" ? [time, time] : time)).map(([began, ended]) => ({ began, ended, changes: [], actor: { kind: "user", id: "人" } })) },
}));

/** Later than what was stored so far, and earlier than what is stored next. */
const momentBetween = async (page: Page) => {
  await page.waitForTimeout(20);
  const moment = Date.now();
  await page.waitForTimeout(20);
  return moment;
};

test("an entry shows the memo as it was, only to be read, until the present is asked for", async ({ page }) => {
  const memo = await newMemo(page);
  const [text, past] = [memo.getByTestId("editable-text"), memo.getByTestId("past-text")];
  await write(page, text.first(), "買い物");
  const before = await momentBetween(page);
  await write(page, text.first(), "明日の");
  await addAtEnd(page, memo, "テキスト");
  await write(page, text.nth(1), "牛乳");
  await tellEntries(page, [await momentBetween(page), before]);
  const { toggle, present, entries } = historyOf(page);
  await toggle.click();
  const [latest, older] = [entries.nth(0).getByRole("button"), entries.nth(1).getByRole("button")];

  await older.click();
  await expect(older).toHaveAttribute("aria-pressed", "true");
  await expect(memo.getByRole("status")).toHaveText(/時点の本文/);
  await expect(past).toHaveText(["買い物"]);
  await expect(text).toHaveCount(0);
  await expect(memo.locator("[contenteditable=plaintext-only]")).toHaveCount(0);
  await latest.click();
  await expect(past).toHaveCount(2);
  await expect(past.nth(1)).toHaveText("牛乳");

  await memo.getByRole("button", { name: "最新に戻る" }).click();
  await expect(text).toHaveCount(2);
  await expect(text.first()).toBeEditable();
  await older.click();
  await expect(past).toHaveText(["買い物"]);
  await expect(present).toHaveAttribute("aria-pressed", "false");
  await present.click();
  await expect(text.first()).toBeEditable();
  await older.click();
  await expect(past).toHaveText(["買い物"]);
  await older.click();
  await expect(text).toHaveCount(2);
  await older.click();
  await expect(past).toHaveText(["買い物"]);
  await toggle.click();
  await expect(text).toHaveCount(2);
});

test("a section in the present shows alone as it was while only its history is open", async ({ page }) => {
  const memo = await newMemo(page);
  await addAtEnd(page, memo, "セクション");
  const section = memo.getByTestId("embed-block");
  await write(page, section.getByTestId("editable-text").first(), "卵");
  await tellEntries(page, [await momentBetween(page)]);
  await write(page, section.getByTestId("editable-text").first(), "牛乳と");
  const { entries } = historyOf(page);
  await toggleHistoryOf(page, section);
  await entries.first().getByRole("button").click();
  await expect(section.getByTestId("past-text")).toHaveText(["卵"]);
  await expect(memo.getByTestId("editable-text")).toHaveCount(1);
  await memo.getByRole("button", { name: "最新に戻る" }).click();
  await expect(section.getByTestId("editable-text")).toHaveCount(1);
});

for (const way of ["最新に戻る", "閉じる", "履歴"]) {
  test(`the past of a section with a section in it goes back to the present by ${way}`, async ({ page }) => {
    const halts: string[] = [];
    page.on("console", (message) => {
      if (message.text().includes("REACTIVITY_HALTED")) halts.push(message.text());
    });
    const memo = await newMemo(page);
    await addAtEnd(page, memo, "セクション");
    const sections = memo.getByTestId("embed-block");
    await write(page, sections.getByTestId("editable-text"), "外");
    await sections.getByTestId("editable-text").click();
    await toolbarsOf(page, "ブロック").below.getByRole("button", { name: "直後にセクションを追加" }).click();
    await expect(sections).toHaveCount(2);
    await write(page, sections.last().getByTestId("editable-text"), "内");

    await toggleHistoryOf(page, sections.first());
    await historyOf(page).entries.first().getByRole("button").click();
    await expect(memo.getByTestId("past-section")).toHaveCount(1);
    if (way === "履歴") await toggleHistoryOf(page, sections.first());
    else await page.getByRole("button", { name: way, exact: true }).click();
    await expect(memo.getByTestId("past-section")).toHaveCount(0);
    await expect(sections).toHaveCount(2);
    expect(halts).toEqual([]);
  });
}

test("a section in a past memo is masked until it is pressed, which adds its history to the list", async ({ page }) => {
  const memo = await newMemo(page);
  await addAtEnd(page, memo, "セクション");
  await write(page, memo.getByTestId("embed-block").getByTestId("editable-text").first(), "卵");
  await momentBetween(page);
  await write(page, memo.getByTestId("editable-text").first(), "買い物");
  const { toggle, list, entries } = historyOf(page);
  const [section, ofSection] = [memo.getByTestId("past-section"), list.locator("[data-section]")];
  await toggle.click();
  await entries.first().getByRole("button").click();
  await expect(memo.getByTestId("past-text")).toHaveText([/買い物$/]);

  await section.getByRole("button", { expanded: false }).click();
  await expect(section.getByTestId("past-text")).toHaveText([/卵$/]);
  await expect(entries).toHaveCount(2);
  // The entry of the memo added the section too.
  await expect(memo.locator("ins")).toHaveText(["買い物", "卵"]);
  await ofSection.getByRole("button").click();
  await expect(memo.locator("ins")).toHaveText(["卵"]);
  await expect(memo.getByRole("status")).toHaveCount(1);

  await section.getByRole("button", { name: "セクションを隠す" }).click();
  await expect(section.getByRole("button", { expanded: false })).toBeVisible();
  await expect(section.getByTestId("past-text")).toHaveCount(0);
  await expect(entries).toHaveCount(1);
  await expect(ofSection).toHaveCount(0);
});

test("the text of then has its annotations, and a failed read is told in its place until a retry succeeds", async ({ page }) => {
  const memo = await newMemo(page);
  await page.getByRole("button", { name: "Learning notes" }).click();
  const mark = (of: Locator) => of.locator("[aria-expanded]").filter({ hasText: /^Event Sourcing$/ }).first();
  await expect(mark(memo)).toBeVisible();
  await tellEntries(page, [Date.now()]);
  let fails = true;
  await page.route("**/api/history/body", (route) => (fails ? route.fulfill({ status: 500 }) : route.continue()));
  const { toggle, entries } = historyOf(page);
  await toggle.click();
  await entries.first().getByRole("button").click();
  await expect(memo.getByRole("alert").first()).toHaveText(/この時点の本文を読み込めません/);
  await expect(memo.getByTestId("past-text")).toHaveCount(0);
  fails = false;
  await memo.getByRole("button", { name: "再読み込み" }).first().click();
  await mark(memo.getByTestId("past-text").filter({ hasText: "Event Sourcing" }).first()).hover();
  await expect(page.getByRole("tooltip").filter({ hasText: "Event Sourcing" })).toBeVisible();
});

test("in the detail view, the history of the details and of a section in them show in one list, with the past body", async ({ page }) => {
  await newMemo(page);
  await tellEntries(page, [Date.now()]);
  await page.getByRole("button", { name: "Event Sourcing" }).first().click();
  const detail = page.getByRole("article", { name: "参照先の詳細" });
  await detail.getByRole("button", { name: "履歴" }).click();
  await detail.getByRole("region", { name: "履歴" }).getByRole("button", { name: /人/ }).click();
  await expect(detail.getByTestId("past-text").first()).toHaveText(/^アプリケーションの状態を/);
  await expect(detail.getByTestId("editable-text")).toHaveCount(0);
  await detail.getByRole("button", { name: "最新に戻る" }).click();
  await expect(detail.getByTestId("editable-text").first()).toBeVisible();

  await detail.getByRole("button", { name: "参照先を編集" }).click();
  await addAtEnd(page, detail, "セクション");
  const section = detail.getByTestId("embed-block");
  await write(page, section.getByTestId("editable-text").first(), "例");
  await page.unroute("**/api/history");
  await toggleHistoryOf(page, section);
  const list = detail.getByRole("region", { name: "履歴" });
  await list.locator("[data-section]").getByRole("button").click();
  const past = detail.getByTestId("past-section");
  await expect(past.getByTestId("past-text")).toHaveText([/例$/]);
  await past.getByRole("button", { name: "セクションを隠す" }).click();
  await expect(list.locator("[data-section]")).toHaveCount(0);
  await past.getByRole("button", { expanded: false }).click();
  await expect(past.getByTestId("past-text")).toHaveText([/例$/]);
  await list.getByRole("button", { name: "最新の状態" }).click();
  await expect(detail.getByTestId("editable-text").first()).toBeVisible();
});

test("an entry marks what it added, removed and changed, until the marks are turned off", async ({ page }) => {
  const opened = Date.now();
  const memo = await newMemo(page);
  const [text, past] = [memo.getByTestId("editable-text"), memo.getByTestId("past-text")];
  const changed = memo.locator("[data-testid=past-text], [data-testid=past-section]").filter({ has: page.locator(":scope > [data-change]") });
  await write(page, text.first(), "買い物");
  await addAtEnd(page, memo, "テキスト");
  await write(page, text.nth(1), "牛乳");
  const first = await momentBetween(page);
  await write(page, text.first(), "明日の");
  await text.first().click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Delete");
  await text.first().blur();
  await expect(memo.locator("s")).toHaveCount(0);
  await addAtEnd(page, memo, "テキスト");
  await write(page, text.nth(2), "卵");
  await addAtEnd(page, memo, "セクション");
  await write(page, memo.getByTestId("embed-block").getByTestId("editable-text"), "店");
  const second = await momentBetween(page);
  await tellEntries(page, [second, [first, second], [opened, first]]);
  const { toggle, entries } = historyOf(page);
  await toggle.click();

  await entries.nth(1).getByRole("button").click();
  await expect(changed).toHaveText([/^ブロックを追加卵$/, /^セクションを追加店/]);
  const railOf = (block: Locator) => block.getByTestId("rail").first().evaluate((element) => {
    const { borderLeftWidth, borderLeftColor } = getComputedStyle(element);
    return [element.getBoundingClientRect().x, borderLeftWidth, borderLeftColor];
  });
  expect(await railOf(changed.nth(0))).toEqual(await railOf(changed.nth(1)));
  await expect(memo.locator("ins")).toHaveText(["明日の", "卵"]);
  await expect(memo.locator("del")).toHaveText(["買"]);
  await expect(memo.locator("del")).toHaveCSS("text-decoration-line", "none");
  await expect(past.nth(1)).toHaveText("牛乳");
  const marks = memo.getByRole("button", { name: "差分を表示" });
  await marks.click();
  await expect(memo.locator("ins, del")).toHaveCount(0);
  await expect(changed).toHaveCount(0);
  await expect(past).toHaveCount(3);
  await marks.click();
  await expect(memo.locator("ins")).toHaveCount(2);

  await entries.nth(2).getByRole("button").click();
  await expect(memo.locator("ins")).toHaveText(["買い物", "牛乳"]);
  await entries.nth(0).getByRole("button").click();
  await expect(memo.getByText("この編集の前後で本文に違いはありません")).toBeVisible();
  await expect(memo.locator("ins, del")).toHaveCount(0);
});

test("a section that came or went as a whole has all in it marked, also beside the present", async ({ page }) => {
  const memo = await newMemo(page);
  await write(page, memo.getByTestId("editable-text").first(), "買い物");
  const start = await momentBetween(page);
  await addAtEnd(page, memo, "セクション");
  const section = memo.getByTestId("embed-block");
  await write(page, section.getByTestId("editable-text").first(), "卵");
  const added = await momentBetween(page);
  const { toggle, entries } = historyOf(page);
  const past = memo.getByTestId("past-section");

  // Beside the present, the section added since is marked there.
  await tellEntries(page, [[start - 1, start]]);
  await toggle.click();
  await entries.first().getByRole("button").click();
  await page.getByRole("button", { name: "現在と並べて表示" }).click();
  await expect(section.locator("ins")).toHaveText(["卵"]);
  await page.getByRole("button", { name: "現在と並べて表示" }).click();
  await toggle.click();

  await section.click({ position: { x: 3, y: 3 } });
  await page.getByRole("toolbar", { name: "セクションの操作" }).getByRole("button", { name: "セクションを外す" }).click();
  await expect(section).toHaveCount(0);
  const removed = await momentBetween(page);
  await tellEntries(page, [[added, removed], [start, added]]);
  await toggle.click();
  const ofMemo = entries.and(page.locator(":not([data-section])"));
  await ofMemo.nth(1).getByRole("button").click();
  await past.getByRole("button", { expanded: false }).click();
  await expect(past.locator("ins")).toHaveText(["卵"]);
  await ofMemo.nth(0).getByRole("button").click();
  await expect(past.locator("del")).toHaveText(["卵"]);
  await past.getByTestId("past-text").click();
  await expect(page.getByRole("button", { name: "ブロックを元に戻す" })).toHaveCount(0);

  // Beside the present, the section gone since is marked in the past.
  await ofMemo.nth(1).getByRole("button").click();
  await page.getByRole("button", { name: "現在と並べて表示" }).click();
  await expect(past.locator("del")).toHaveText(["卵"]);
});

/** Annotates `text` as a new topic of its name. */
const annotateAsTopic = async (page: Page, editor: Locator, text: string) => {
  await annotate(page, editor, text);
  await page.getByRole("group", { name: "注釈" }).getByRole("button", { name: "を登録" }).click();
  await expect(editor.locator("[aria-expanded]")).toHaveText(text);
  await expect(editor.locator('[data-state="pending"]')).toHaveCount(0);
};

/** The only one of `editor`. Resolves once the server has answered. */
const deleteAnnotation = async (page: Page, editor: Locator) => {
  await editor.locator("[aria-expanded]").hover();
  const answered = page.waitForResponse((response) => response.url().endsWith("/api/command"));
  await page.getByRole("tooltip").getByRole("button", { name: "注釈を削除" }).click();
  expect(await (await answered).json()).toMatchObject({ ok: true });
};

test("an entry marks the annotations that it added and removed, and tells them in words", async ({ page }) => {
  const memo = await newMemo(page);
  const text = memo.getByTestId("editable-text").first();
  await write(page, text, "買い物に行く");
  const written = await momentBetween(page);
  await annotateAsTopic(page, text, "買い物");
  const annotated = await momentBetween(page);
  await deleteAnnotation(page, text);
  await expect(text.locator("[aria-expanded]")).toHaveCount(0);
  const deleted = await momentBetween(page);
  const { toggle, entries } = historyOf(page);
  await toggle.click();
  await expect(entries.first()).toHaveText(/注釈 1 か所/);
  await toggle.click();
  await tellEntries(page, [[annotated, deleted], [written, annotated]]);
  await toggle.click();
  const mark = memo.getByTestId("past-text").locator("[aria-expanded]");

  await entries.nth(1).getByRole("button").click();
  await expect(mark).toHaveText("買い物");
  await expect(mark).toHaveAttribute("data-state", "added");
  await expect(memo.getByText("注釈を追加", { exact: true })).toBeVisible();
  await expect(memo.locator("ins, del")).toHaveCount(0);
  await mark.hover();
  await expect(page.getByRole("tooltip")).toContainText("買い物");

  await entries.nth(0).getByRole("button").click();
  await expect(mark).toHaveAttribute("data-state", "removed");
  await expect(memo.getByText("注釈を削除", { exact: true })).toBeVisible();
  await memo.getByRole("button", { name: "差分を表示" }).click();
  await expect(memo.getByTestId("past-text")).toHaveText("買い物に行く");
  await expect(mark).toHaveCount(0);
});

test("an entry that removed an end of an annotation shows it on what was left, and tells of no change of it, until that is restored", async ({ page }) => {
  const memo = await newMemo(page);
  const text = memo.getByTestId("editable-text").first();
  await write(page, text, "京都タワーに行く");
  await annotateAsTopic(page, text, "京都タワー");
  const annotated = await momentBetween(page);
  await select(text, 5);
  await page.keyboard.press("Backspace");
  await text.blur();
  await expect(text.locator("[aria-expanded]")).toHaveText("京都タワ");
  await expect(text.locator('[data-status="pending"]')).toHaveCount(0);
  const removed = await momentBetween(page);
  await tellEntries(page, [[annotated, removed]]);
  const { toggle, entries } = historyOf(page);
  await toggle.click();
  await entries.first().getByRole("button").click();
  const mark = memo.getByTestId("past-text").locator('[data-tip="注釈の表示"]');
  await expect(memo.locator("del")).toHaveText("ー");
  await expect(mark).toHaveText("京都タワ");
  await expect(mark).not.toHaveAttribute("data-state", /./);
  await expect(memo.getByText("注釈を変更", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "現在と並べて表示" }).click();
  for (const name of ["過去の本文", "現在の本文"]) {
    const marked = page.getByRole("region", { name }).locator('[data-tip="注釈の表示"]');
    await expect(marked).toHaveText("京都タワ");
    await expect(marked).not.toHaveAttribute("data-state", /./);
  }
  await page.getByRole("button", { name: "現在と並べて表示" }).click();
  await memo.locator("del").hover();
  await page.getByRole("button", { name: "テキストを元に戻す" }).click();
  await toggle.click();
  await expect(text.locator("[aria-expanded]")).toHaveText("京都タワー");
});

test("what an entry removed comes back from the diff, and is offered only while it is gone and the memo is edited", async ({ page }) => {
  const memo = await newMemo(page);
  const [text, past] = [memo.getByTestId("editable-text"), memo.getByTestId("past-text")];
  await write(page, text.first(), "買い物に行く");
  await annotateAsTopic(page, text.first(), "行く");
  await addAtEnd(page, memo, "テキスト");
  await write(page, text.nth(1), "牛乳");
  await addAtEnd(page, memo, "セクション");
  const section = memo.getByTestId("embed-block");
  await write(page, section.getByTestId("editable-text"), "店");
  const written = await momentBetween(page);

  await text.first().click();
  await page.keyboard.press("Home");
  for (let count = 0; count < 3; count++) await page.keyboard.press("Delete");
  await text.first().blur();
  await expect(memo.locator("s")).toHaveCount(0);
  await text.nth(1).click();
  await page.keyboard.press("End");
  for (let count = 0; count < 2; count++) await page.keyboard.press("Backspace");
  await expectText(text.nth(1), /^$/);
  await page.keyboard.press("Backspace");
  await section.click({ position: { x: 3, y: 3 } });
  await page.getByRole("toolbar", { name: "セクションの操作" }).getByRole("button", { name: "セクションを外す" }).click();
  await deleteAnnotation(page, text.first());
  await expect(text).toHaveCount(1);
  await expect(text.locator("[aria-expanded]")).toHaveCount(0);
  await tellEntries(page, [[written, await momentBetween(page)]]);
  const { toggle, entries } = historyOf(page);
  await toggle.click();
  await entries.first().getByRole("button").click();

  const restore = (what: string) => page.getByRole("button", { name: `${what}を元に戻す` });
  const removed = past.first().locator("del");
  const mark = past.first().locator('[data-state="removed"]');
  /** Selects a block by its rail. */
  const select = (block: Locator) => block.click({ position: { x: 1, y: 3 } });
  const [removedBlock, removedSection] = [past.nth(1), memo.getByTestId("past-section")];
  const colorOf = (popover: Locator) => popover.evaluate((element) => getComputedStyle(element).backgroundColor);
  await expect(removed).toHaveText("買い物");
  await expect(restore("ブロック")).toHaveCount(0);
  await select(removedBlock);
  await expect(restore("ブロック")).toBeVisible();
  const color = await colorOf(page.getByRole("toolbar", { name: "ブロックの操作" }));
  // The toolbar is over the start of the text above.
  await page.keyboard.press("Escape");
  await removed.hover();
  expect(await colorOf(page.getByRole("tooltip").filter({ has: restore("テキスト") }))).toBe(color);

  await page.getByRole("button", { name: "メモ帳の編集を終える" }).click();
  await select(removedBlock);
  await expect(restore("ブロック")).toHaveCount(0);
  await select(removedSection);
  await expect(restore("セクション")).toHaveCount(0);
  await removed.hover();
  await mark.hover();
  await expect(page.getByRole("tooltip")).toContainText("注釈を削除");
  await expect(restore("テキスト")).toHaveCount(0);
  await expect(restore("注釈")).toHaveCount(0);
  await page.getByRole("button", { name: "メモ帳を編集" }).click();

  await removedBlock.focus();
  await page.keyboard.press("Control+.");
  await expect(restore("ブロック")).toHaveAttribute("data-active");
  await page.keyboard.press("Escape");
  await expect(removedBlock).toBeFocused();
  await page.keyboard.press("Control+.");
  await page.keyboard.press("Enter");
  await expect(restore("ブロック")).toHaveCount(0);
  await select(removedSection);
  await restore("セクション").click();
  await expect(restore("セクション")).toHaveCount(0);
  await removed.locator("..").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+.");
  await expect(restore("テキスト")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(restore("テキスト")).toHaveCount(0);
  await mark.hover();
  await restore("注釈").click();
  await expect(restore("注釈")).toHaveCount(0);
  await expect(removed).toHaveText("買い物");

  await memo.getByRole("button", { name: "最新に戻る" }).click();
  await expect(text).toHaveText(["買い物に行く", "牛乳", "店"]);
  await expect(text.first().locator("[aria-expanded]")).toHaveText("行く");
  await expect(memo.getByRole("alert")).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "買い物に行く" }).click();
  await expect(text).toHaveText(["買い物に行く", "牛乳", "店"]);
  await expect(text.first().locator("[aria-expanded]")).toHaveText("行く");
});

/** The memo beside its past: as it was when it had three lines and a section, with the entry of that time chosen. */
const compared = async (page: Page) => {
  const memo = await newMemo(page);
  const text = memo.getByTestId("editable-text");
  await write(page, text.first(), "朝の光\n昼の雨\n夜の星");
  await addAtEnd(page, memo, "テキスト");
  await write(page, text.nth(1), "消える段落");
  await addAtEnd(page, memo, "セクション");
  await write(page, memo.getByTestId("embed-block").getByTestId("editable-text"), "節の本文");
  const then = await momentBetween(page);

  // The middle line goes, and two come before the last one.
  await select(text.first(), 4, 8);
  await page.keyboard.type("霧\n風\n");
  await text.first().blur();
  await expect(memo.locator("s, [data-status=pending]")).toHaveCount(0);
  await memo.getByTestId("text-block").first().click();
  await text.nth(1).click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await expectText(text.nth(1), /^$/);
  await page.keyboard.press("Backspace");
  await expect(text).toHaveCount(2);
  await tellEntries(page, [then]);
  const { toggle, entries } = historyOf(page);
  await toggle.click();
  await entries.first().getByRole("button").click();
  await page.getByRole("button", { name: "現在と並べて表示" }).click();
  const [past, present] = [page.getByRole("region", { name: "過去の本文" }), page.getByRole("region", { name: "現在の本文" })];
  await expect(past.getByTestId("past-text")).toHaveCount(2);
  return { memo, past, present, text: present.getByTestId("editable-text").first() };
};

test("what time a past body is of stays in view at its end, alone and beside the present", async ({ page }) => {
  const memo = await newMemo(page);
  await write(page, memo.getByTestId("editable-text").first(), Array.from({ length: 80 }, (_, index) => `${index} 行目`).join("\n"));
  await tellEntries(page, [await momentBetween(page)]);
  const { toggle, entries } = historyOf(page);
  await toggle.click();
  await entries.first().getByRole("button").click();
  const bar = memo.getByRole("status");
  const seenAtEnd = async () => {
    await expect(memo.getByTestId("past-text")).toContainText("79 行目");
    await memo.getByTestId("past-text").evaluate((element) => element.scrollIntoView({ block: "end" }));
    await expect(bar).toBeInViewport({ ratio: 1 });
    await expect(bar).toContainText("時点の本文");
  };
  await seenAtEnd();
  await page.getByRole("button", { name: "現在と並べて表示" }).click();
  await seenAtEnd();
});

/** Where the characters of `text` are drawn. */
const topOf = (column: Locator, text: string) => column.evaluate((element, wanted) => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const at = node.data.indexOf(wanted);
    if (at === -1) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + 1);
    return range.getBoundingClientRect().top;
  }
  throw new Error(`${wanted} is not drawn`);
}, text);

const expectLevel = (past: Locator, present: Locator, text: string) =>
  expect.poll(async () => Math.abs(await topOf(past, text) - await topOf(present, text)), { message: text }).toBeLessThan(1);

test("a past body beside the present has the same lines and blocks level, and marks what differs in each", async ({ page }) => {
  const { past, present } = await compared(page);
  await expect(past.locator("del")).toHaveText([/^昼の雨/, "消える段落"]);
  await expect(present.locator("ins")).toHaveText([/^霧/, /^風/]);
  for (const line of ["朝の光", "夜の星"]) await expectLevel(past, present, line);
  const [masked, section] = [past.getByTestId("past-section"), present.getByTestId("embed-block")];
  const y = async (locator: Locator) => (await locator.boundingBox())!.y;
  await expect.poll(async () => Math.abs(await y(masked) - await y(section))).toBeLessThan(1);
  expect(await topOf(present, "風") - await topOf(present, "霧")).toBeLessThan(40);

  await masked.getByRole("button", { expanded: false }).click();
  await expectLevel(past, present, "節の本文");

  await page.getByRole("button", { name: "差分を表示" }).click();
  await expect(page.locator("ins, del, [data-change]")).toHaveCount(0);
  await expectLevel(past, present, "夜の星");

  await page.setViewportSize({ width: 900, height: 700 });
  await expectLevel(past, present, "夜の星");
  await page.getByRole("button", { name: "現在と並べて表示" }).click();
  await expect(present).toHaveCount(0);
  await expect(page.getByTestId("past-text").first()).toBeVisible();
});

test("the present is edited beside its past, which stays level, and gets back what was removed", async ({ page }) => {
  const { past, present, text } = await compared(page);
  await expectLevel(past, present, "夜の星");
  await select(text, 4);
  await page.keyboard.type("雲\n雪\n");
  await expectText(text, /^朝の光\n雲\n雪\n霧\n風\n夜の星$/);
  await expect(present.locator("ins")).toHaveText([/^雲/, /^雪/, /^霧/, /^風/]);
  await expectLevel(past, present, "夜の星");

  // The caret and Backspace meet the text alone, also where there is space above a line.
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.type("北");
  await expectText(text, /\n北風\n夜の星$/);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  await page.keyboard.press("Backspace");
  await expectText(text, /\n北風夜の星$/);
  await page.keyboard.press("Enter");
  await expectText(text, /\n北風\n夜の星$/);

  await past.locator("del").first().hover();
  await page.getByRole("button", { name: "テキストを元に戻す" }).click();
  await expect(past.locator("del")).toHaveText(["消える段落"]);
  await expectText(text, /昼の雨/);
  await expectLevel(past, present, "昼の雨");
  await past.getByTestId("past-text").nth(1).click({ position: { x: 1, y: 3 } });
  await page.getByRole("button", { name: "ブロックを元に戻す" }).click();
  await expect(present.getByTestId("editable-text")).toHaveCount(3);
  await expectLevel(past, present, "消える段落");
});

test("beside the present, an annotation that came since is marked on it, and the past of a section alone is in the present of the rest", async ({ page }) => {
  const memo = await newMemo(page);
  const text = memo.getByTestId("editable-text");
  await write(page, text.first(), "買い物に行く");
  await addAtEnd(page, memo, "セクション");
  const section = memo.getByTestId("embed-block");
  await write(page, section.getByTestId("editable-text"), "店");
  const then = await momentBetween(page);
  await write(page, section.getByTestId("editable-text"), "近くの");
  await annotateAsTopic(page, text.first(), "行く");
  await tellEntries(page, [then]);
  const { toggle, entries, present: latest } = historyOf(page);
  await toggle.click();
  await page.getByRole("button", { name: "現在と並べて表示" }).click();
  const [past, present] = [page.getByRole("region", { name: "過去の本文" }), page.getByRole("region", { name: "現在の本文" })];
  // There is nothing to compare the present with yet.
  await expect(present).toHaveCount(0);
  await entries.first().getByRole("button").click();
  await expect(present.locator('[data-state="added"]')).toHaveText("行く");
  await expect(past.locator("[data-state]")).toHaveCount(0);
  await latest.click();
  await expect(present).toHaveCount(0);
  await expect(text.first()).toBeEditable();

  await toggle.click();
  await toggleHistoryOf(page, section);
  await entries.first().getByRole("button").click();
  await expect(past.getByTestId("past-text")).toHaveText(["店"]);
  await expect(past.getByTestId("editable-text")).toHaveText(["買い物に行く"]);
  await expect(past.getByTestId("editable-text")).toHaveAttribute("contenteditable", "false");
  await expect(present.getByTestId("editable-text").first()).toBeEditable();
  await expect(present.locator("ins")).toHaveText(["近くの"]);
  await expectLevel(past, present, "店");
});

test("the space that a removed line leaves beside its past is no part of the text that is edited", async ({ page }) => {
  const memo = await newMemo(page);
  const editor = memo.getByTestId("editable-text").first();
  await write(page, editor, "朝の光\n昼の雨\n夜の星\n次の朝");
  const then = await momentBetween(page);
  await select(editor, 4, 8);
  await page.keyboard.press("Backspace");
  await editor.blur();
  await expect(memo.locator("s, [data-status=pending]")).toHaveCount(0);
  await tellEntries(page, [then]);
  const { toggle, entries } = historyOf(page);
  await toggle.click();
  await entries.first().getByRole("button").click();
  await page.getByRole("button", { name: "現在と並べて表示" }).click();
  const [past, present] = [page.getByRole("region", { name: "過去の本文" }), page.getByRole("region", { name: "現在の本文" })];
  const text = present.getByTestId("editable-text");
  await expect(past.locator("del")).toHaveText(/^昼の雨/);
  for (const line of ["朝の光", "夜の星", "次の朝"]) await expectLevel(past, present, line);
  expect(await topOf(present, "夜の星") - await topOf(present, "朝の光")).toBeGreaterThan(40);

  await select(text, 9);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Home");
  await page.keyboard.type("深");
  await expectText(text, /^朝の光\n深夜の星\n次の朝$/);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("End");
  await page.keyboard.type("り");
  await expectText(text, /^朝の光り\n深夜の星\n次の朝$/);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  await page.keyboard.press("Backspace");
  await expectText(text, /^朝の光り深夜の星\n次の朝$/);
  await expectLevel(past, present, "次の朝");
});
