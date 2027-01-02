import { expect, type Locator, type Page } from "@playwright/test";

import { annotate, expectText, menuOf, select, selectText, textOf } from "./text";
import { samplesStored, test } from "./test";

/** `name` is `(anonymous)` for a client that is signed out. */
const pane = (page: Page, name: string) => {
  const root = page.locator("section", { has: page.getByRole("heading", { name: `Client ${name}`, exact: true }) });
  // The main text chunk comes first; the detail view adds the text chunks of the details below it.
  const editor = root.getByTestId("editable-text").first();
  return {
    root,
    editor,
    toggle: root.getByRole("button", { name: /^(online|offline)$/ }),
    panel: root.getByRole("group", { name: "注釈" }),
    marks: editor.locator("span[aria-expanded]"),
    detail: root.getByRole("article", { name: "参照先の詳細" }),
    pending: root.getByText(/^pending \d+/),
    role: root.getByTestId("role"),
    streams: root.getByTestId("streams"),
    settings: root.getByRole("button", { name: "権限設定" }),
    editToggle: root.getByRole("button", { name: /^ペイン(を編集|の編集を終える)$/ }),
    workspaceAccess: root.getByRole("region", { name: /^ワークスペース「.*」 の権限$/ }),
    documentAccess: root.getByRole("region", { name: /^ドキュメント「.*」 の権限$/ }),
  };
};

/** `access` is a region of the panel. */
const grantIn = async (access: Locator, user: string, role: string) => {
  await access.getByLabel("付与するユーザー").fill(user);
  await access.getByLabel("付与する権限").selectOption(role);
  await access.getByRole("button", { name: "付与" }).click();
};

/**
 * At a latency of `ms`, one way, for `steps` alone, so that only what shows while a message is on its way waits for the
 * network.
 * @example
 *   await withLatency(a.root, 300, async () => {
 *     await comment(page, a, "ID", "送信中のコメント");
 *     await expect(a.editor.locator('[data-state="pending"]')).toHaveText("ID");
 *   });
 */
const withLatency = async (roots: Locator | readonly Locator[], ms: 300 | 1500, steps: () => Promise<void>) => {
  const all = Array.isArray(roots) ? roots : [roots];
  const set = (value: number) => Promise.all(all.map((root) => root.getByLabel("latency").selectOption(String(value))));
  await set(ms);
  try {
    await steps();
  } finally {
    await set(0);
  }
};

const streamsOf = async (streams: Locator) => Number((await streams.textContent())?.match(/\d+/)?.[0]);

/**
 * For a test that sets a latency: the commands go one at a time at the latency each way, and the other pane then waits
 * for the answer of its watch, subscribes to the new link, and receives the link's events.
 */
const annotationArrives = { timeout: 10_000 };

/** In UTF-16 code units. */
const caretOf = (editor: Locator) =>
  editor.evaluate((element) => {
    const selection = document.getSelection()!;
    const before = document.createRange();
    before.setStart(element, 0);
    before.setEnd(selection.focusNode!, selection.focusOffset);
    return before.toString().length;
  });

const seeded = /^Event Sourcing では/;

test.beforeEach(async ({ page }) => {
  await page.goto("/#/prototype");
  await expect(pane(page, "A").editor).toBeVisible(samplesStored);
  for (const { root, editor, role } of [pane(page, "A"), pane(page, "B")]) {
    await expectText(editor, seeded);
    // The text shows before the role and the names of the referents arrive, which make it editable and move it.
    await expect(role).toHaveText(/^role (owner|editor)$/);
    await expect(root.getByRole("button", { name: "TCP/IP", exact: true })).toBeVisible();
  }
});

test("an edit in one pane shows in the other", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("追記");
  await a.editor.blur();
  await expectText(b.editor, /追記$/);
  await expect(a.pending).toHaveText(/^pending 0/);
});

test("the caret stays after the same character when another pane's edit arrives", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  const caret = (await textOf(b.editor)).indexOf("コマンド");
  await withLatency([a.root, b.root], 300, async () => {
    await select(a.editor, 0);
    await page.keyboard.type("X");
    await a.editor.blur();
    // A page holds one selection, so the caret is put in B once A's edit is committed and still on its way to B.
    await select(b.editor, caret);
    await expectText(b.editor, /^X/);
  });
  expect(await caretOf(b.editor)).toBe(caret + 1);
});

test("a draft, the caret and a selection stay while a burst of another pane's edits arrives", async ({ page }) => {
  const [a, b] = [pane(page, "A"), pane(page, "B")];
  /** Has B commit each of `texts` at the start while offline, and returns what sends them all without moving the focus. */
  const burst = async (texts: readonly string[]) => {
    await b.toggle.click();
    for (const text of texts) {
      await select(b.editor, 0);
      await page.keyboard.insertText(text);
      await b.editor.blur();
    }
    return () => b.toggle.evaluate((button: HTMLElement) => button.click());
  };
  const [head, typed] = ["Event", "abcdefghij"];
  const rest = (await textOf(a.editor)).slice(head.length);

  const sendFirst = await burst(["い", "ろ", "は"]);
  await select(a.editor, head.length);
  await page.keyboard.type(typed.slice(0, 5), { delay: 50 });
  await sendFirst();
  await page.keyboard.type(typed.slice(5), { delay: 50 });
  expect(await textOf(a.editor)).toContain(`${head}${typed}`);
  await expect.poll(() => textOf(a.editor)).toBe(`はろい${head}${typed}${rest}`);
  expect(await caretOf(a.editor)).toBe(`はろい${head}${typed}`.length);
  await expect.poll(() => textOf(b.editor)).toBe(`はろい${head}${typed}${rest}`);

  const sendSecond = await burst(["1", "2", "3"]);
  await selectText(a.editor, typed);
  await sendSecond();
  await expect.poll(() => textOf(a.editor)).toBe(`321はろい${head}${typed}${rest}`);
  expect(await page.evaluate(() => document.getSelection()!.toString())).toBe(typed);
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
  expect(await textOf(b.editor)).not.toMatch(/へんかん/);

  await cdp.send("Input.insertText", { text: "変換" });
  await expectText(b.editor, /変換$/);
  expect(await textOf(b.editor)).not.toMatch(/へんかん/);
});

test("an offline pane converges with the other once it is back online", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await expect(b.toggle).toHaveAttribute("data-online", "");
  await b.toggle.click();
  await expect(b.toggle).toHaveText("offline");
  // A false data attribute is left out, so the online variants no longer apply.
  await expect(b.toggle).not.toHaveAttribute("data-online");

  await select(a.editor, 0);
  await page.keyboard.type("A:");
  await a.editor.blur();
  await b.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(":B");
  await b.editor.blur();

  await expectText(a.editor, /^A:/);
  await page.waitForTimeout(1000);
  expect(await textOf(b.editor)).not.toMatch(/^A:/);
  await expect(b.pending).toHaveText(/^pending 1/);

  await b.toggle.click();
  await expectText(b.editor, /^A:.*:B$/s);
  await expect.poll(() => textOf(a.editor)).toBe(await textOf(b.editor));
  await expect(b.pending).toHaveText(/^pending 0/);
});

test("Enter inserts a line break that reaches the other pane, also at the end of the text", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("行末");
  await page.keyboard.press("Enter");
  await page.keyboard.type("次の行");
  await page.keyboard.press("Enter");
  await a.editor.blur();

  await expectText(b.editor, /行末\n次の行\n$/);
  // The empty last line shows through a placeholder, which is not part of the text.
  await expect(b.editor.locator("br")).toHaveCount(1);
  await expect.poll(() => textOf(a.editor)).toBe(await textOf(b.editor));
});

/** Tooltips are rendered at the end of the page, outside the panes. */
const tooltip = (page: Page, text: string | RegExp) => page.getByRole("tooltip").filter({ hasText: text });

test("hovering the seeded topic shows the beginning of its details", async ({ page }) => {
  const a = pane(page, "A");
  await a.marks.first().hover();
  const tip = tooltip(page, "Event Sourcing");
  await expect(tip.getByTestId("referent-summary")).toHaveText(/^アプリケーションの状態を.*…$/);
});

test("the summary of a tooltip shows that it is loading until the details arrive, and never that there are none", async ({ page }) => {
  // Every text the summary shows, recorded as the page changes it.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { summaries: string[] }).summaries = seen;
    new MutationObserver(() => {
      for (const summary of document.querySelectorAll("[data-testid=referent-summary]")) {
        const text = summary.textContent ?? "";
        if (seen.at(-1) !== text) seen.push(text);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const a = pane(page, "A");
  await withLatency(a.root, 300, async () => {
    await a.marks.first().hover();
    await expect(tooltip(page, "Event Sourcing").getByTestId("referent-summary")).toHaveText(/^アプリケーションの状態を/);
  });
  const seen = await page.evaluate(() => (window as unknown as { summaries: string[] }).summaries);
  expect(seen[0]).toBe("読み込み中…");
  expect(seen).not.toContain("詳細はまだありません");
});

test("a tooltip opened again after the grace period shows the kept details at once, refreshing them from the server", async ({ page }) => {
  const a = pane(page, "A");
  const shown = await streamsOf(a.streams);
  await a.marks.first().hover();
  const summary = tooltip(page, "Event Sourcing").getByTestId("referent-summary");
  await expect(summary).toHaveText(/^アプリケーションの状態を/);
  await page.mouse.move(0, 0);
  await expect(tooltip(page, "Event Sourcing")).toHaveCount(0);
  await expect.poll(() => streamsOf(a.streams), { timeout: 10_000 }).toBe(shown);

  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { summaries: string[] }).summaries = seen;
    new MutationObserver(() => {
      for (const found of document.querySelectorAll("[data-testid=referent-summary]")) {
        const text = found.textContent ?? "";
        if (seen.at(-1) !== text) seen.push(text);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const refreshing = tooltip(page, "Event Sourcing").getByTestId("referent-refreshing");
  await withLatency(a.root, 1500, async () => {
    await a.marks.first().hover();
    await expect(summary).toHaveText(/^アプリケーションの状態を/, { timeout: 500 });
    await expect(refreshing).toHaveAttribute("data-shown", "", { timeout: 1000 });
    await expect(refreshing).not.toHaveAttribute("data-shown", { timeout: 10_000 });
  });
  const seen = await page.evaluate(() => (window as unknown as { summaries: string[] }).summaries);
  expect(seen).not.toContain("読み込み中…");
});

test("a span linked to an existing referent as a new alias shows in the other pane's detail view", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await annotate(page, a.editor, "Sourcing");
  await expect(a.panel.getByText("Event Sourcing")).toBeVisible();
  await a.panel.getByRole("button", { name: "別名に追加して関連付ける" }).click();
  await expect(a.panel).toHaveCount(0);

  await b.root.getByRole("button", { name: "Event Sourcing", exact: true }).click();
  await expect(b.detail.getByTestId("referent-aliases")).toHaveText(/Sourcing/);
  await expect(b.detail.getByText("「Event Sourcing」")).toBeVisible();
  await expect(b.detail.getByText("「Sourcing」")).toBeVisible();
});

test("a new topic is highlighted in both panes, and its details edited in one show in the other's tooltip", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await expect(b.marks).toHaveCount(1);

  await annotate(page, a.editor, "コマンド");
  await a.panel.getByRole("button", { name: "「コマンド」を登録" }).click();
  await expect(a.marks).toHaveCount(2);
  await expect(b.marks).toHaveCount(2, annotationArrives);
  await expect(b.root.getByRole("button", { name: "コマンド", exact: true })).toBeVisible();

  // What the pane has yet to receive could move the text away from the pointer.
  await expect(a.pending).toHaveText(/^pending 0/);
  await a.marks.filter({ hasText: "コマンド" }).hover();
  await expect(tooltip(page, "詳細はまだありません")).toBeVisible();
  await tooltip(page, "コマンド").getByRole("button", { name: "詳細を開く" }).click();
  const details = a.detail.getByTestId("editable-text").first();
  await a.detail.getByRole("button", { name: "参照先を編集" }).click();
  await expect(details).toBeEditable();
  await details.click();
  await page.keyboard.type("集約に送る操作の要求");
  await details.blur();

  await b.marks.filter({ hasText: "コマンド" }).hover();
  await expect(tooltip(page, "集約に送る操作の要求")).toBeVisible();
});

test("a comment is highlighted in both panes, and its tooltip shows the comment", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await annotate(page, a.editor, "ID");
  await a.panel.getByRole("textbox", { name: "コメント" }).fill("文字ごとの ID ではなく piece と offset");
  await a.panel.getByRole("button", { name: "コメントを付ける" }).click();

  await expect(b.marks).toHaveCount(2, annotationArrives);
  await b.marks.filter({ hasText: "ID" }).hover();
  const tip = tooltip(page, "文字ごとの ID ではなく piece と offset");
  await expect(tip).toBeVisible();
  await expect(tip.getByText("コメント", { exact: true })).toBeVisible();
  // Comments are reached from their spans, not from the list of referents.
  await expect(b.root.getByRole("button", { name: "ID", exact: true })).toHaveCount(0);
});

test("a commenter can comment, and their text edit is rolled back as rejected", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await expect(a.role).toHaveText("role owner");
  await expect(b.role).toHaveText("role editor");
  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of B").selectOption("commenter");
  await expect(b.role).toHaveText("role commenter");

  await b.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("！");
  await b.editor.blur();
  await expect(b.root.getByText(/rejected 1 \(needs editor\)/)).toBeVisible();
  await expectText(b.editor, /変わらない。$/);
  expect(await textOf(a.editor)).not.toMatch(/！/);

  await annotate(page, b.editor, "ID");
  await b.panel.getByRole("textbox", { name: "コメント" }).fill("piece と offset で指す");
  await b.panel.getByRole("button", { name: "コメントを付ける" }).click();
  await expect(a.marks).toHaveCount(2, annotationArrives);
  await expect(b.root.getByText(/rejected 1 /)).toBeVisible();
});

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
  const menu = menuOf(page);
  await expect(menu).toHaveCount(0);

  const selected = await dragSelect(page, a.editor, "コマンド");
  await expect(menu).toBeVisible();
  // Above the selection, centered on its end, once it has popped in from a little lower.
  await menu.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  const placed = (await menu.boundingBox())!;
  expect(placed.y + placed.height).toBeLessThan(selected.y2);
  expect(Math.abs(placed.x + placed.width / 2 - (selected.x2 + 1))).toBeLessThan(2);
  await menu.getByRole("button", { name: "注釈を付ける" }).click();
  await expect(menu).toHaveCount(0);

  await expect(a.panel.getByRole("heading", { name: "「コマンド」に注釈を付ける" })).toBeVisible();
  await a.panel.getByRole("button", { name: "「コマンド」を登録" }).click();
  await expect(b.marks.filter({ hasText: "コマンド" })).toHaveCount(1);
});

test("the selection menu closes when the selection is cleared", async ({ page }) => {
  const a = pane(page, "A");
  const menu = menuOf(page);
  await dragSelect(page, a.editor, "イベントの列");
  await expect(menu).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(menu).toHaveCount(0);
});

test("a selection with the menu open can be deleted or typed over, and the change reaches the other pane", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await dragSelect(page, a.editor, "イベントの列");
  await expect(menuOf(page)).toBeVisible();
  // The menu takes no focus, so the keys still reach the text.
  await page.keyboard.press("Backspace");
  await expect(menuOf(page)).toHaveCount(0);
  await a.editor.blur();
  await expectText(b.editor, /状態をから組み立てる/);

  await dragSelect(page, a.editor, "組み立てる");
  await expect(menuOf(page)).toBeVisible();
  await page.keyboard.type("作る");
  await a.editor.blur();
  await expectText(b.editor, /状態をから作る。/);
});

test("a pane subscribes to the streams of a detail view while it is open, and lets them go after the grace period", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await expect(a.marks).toHaveCount(1);
  const shown = await streamsOf(a.streams);
  await expect.poll(() => streamsOf(b.streams)).toBe(shown);

  await a.root.getByRole("button", { name: "Event Sourcing", exact: true }).click();
  await expect(a.detail.getByText(/^アプリケーションの状態を/)).toBeVisible();
  // The details document and its text chunk, and the link to them, are read only by the pane that shows them.
  await expect.poll(() => streamsOf(a.streams)).toBeGreaterThan(shown);
  expect(await streamsOf(b.streams)).toBe(shown);

  await a.detail.getByRole("button", { name: "閉じる" }).click();
  await expect.poll(() => streamsOf(a.streams), { timeout: 10_000 }).toBe(shown);
});

test("an owner grants, changes and revokes roles, and a revoked pane loses the text until it is granted again", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await expectText(b.editor, /^Event Sourcing では/);
  await a.settings.click();

  await grantIn(a.workspaceAccess, "C", "viewer");
  await expect(a.workspaceAccess.getByLabel("role of C")).toHaveValue("viewer");
  await a.workspaceAccess.getByLabel("role of C").selectOption("annotator");
  await expect(a.workspaceAccess.getByLabel("role of C")).toHaveValue("annotator");

  await a.workspaceAccess.getByRole("button", { name: "revoke B" }).click();
  await expect(b.role).toHaveText("role none");
  await expectText(b.editor, /^$/);

  await grantIn(a.workspaceAccess, "B", "viewer");
  await expect(b.role).toHaveText("role viewer");
  await expectText(b.editor, /^Event Sourcing では/);
});

test("a document can be given roles of its own, which then decide it in place of the workspace's", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.settings.click();
  await expect(a.documentAccess.getByText("ワークスペースと同じ権限を使っています")).toBeVisible();
  await a.workspaceAccess.getByLabel("role of B").selectOption("viewer");
  await expect(b.role).toHaveText("role viewer");

  // It starts with the grants of the workspace.
  await a.documentAccess.getByRole("button", { name: "ここで個別に設定する" }).click();
  await expect(a.documentAccess.getByLabel("role of A")).toHaveValue("owner");
  await expect(a.documentAccess.getByLabel("role of B")).toHaveValue("viewer");
  await a.documentAccess.getByLabel("role of B").selectOption("editor");
  await expect(b.role).toHaveText("role editor");
  await expect(a.workspaceAccess.getByLabel("role of B")).toHaveValue("viewer");

  // B sees the roles, but only an owner changes them.
  await b.settings.click();
  await expect(b.workspaceAccess.getByLabel("role of B")).toBeDisabled();
  await expect(b.documentAccess.getByLabel("role of B")).toHaveValue("editor");

  // Taken off the document alone, B loses its text and keeps the rest of the workspace.
  await a.documentAccess.getByRole("button", { name: "revoke B" }).click();
  await expect(b.role).toHaveText("role none");
  await expectText(b.editor, /^$/);
  await expect(b.workspaceAccess.getByLabel("role of B")).toHaveValue("viewer");
  await expect(b.root.getByRole("button", { name: "Event Sourcing", exact: true })).toBeVisible();
  await expect(a.root.getByText(/rejected/)).toHaveCount(0);
});

test("the last owner of an access cannot give up the role", async ({ page }) => {
  const a = pane(page, "A");
  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of A").selectOption("editor");
  await expect(a.root.getByText(/rejected 1 \(lastOwner\)/)).toBeVisible();
  await expect(a.role).toHaveText("role owner");
  await expect(a.workspaceAccess.getByLabel("role of A")).toHaveValue("owner");
});

test("a signed-out pane reads what everyone may, and signs in to what signed-in users may", async ({ page }) => {
  const a = pane(page, "A");
  await page.getByRole("button", { name: "クライアントを追加" }).click();
  const guest = pane(page, "(anonymous)");
  await expect(guest.role).toHaveText("role none");
  await expectText(guest.editor, /^$/);

  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of everyone").selectOption("viewer");
  await expect(guest.role).toHaveText("role viewer");
  await expectText(guest.editor, /^Event Sourcing では/);

  await a.workspaceAccess.getByLabel("role of signedIn").selectOption("commenter");
  await guest.root.getByLabel("ログインする名前").fill("C");
  await guest.root.getByRole("button", { name: "ログイン" }).click();
  const c = pane(page, "C");
  await expect(c.role).toHaveText("role commenter");

  await a.workspaceAccess.getByLabel("role of everyone").selectOption("");
  await expect(c.role).toHaveText("role commenter");
  await c.root.getByRole("button", { name: "ログアウト" }).click();
  await expect(pane(page, "(anonymous)").role).toHaveText("role none");
});

test("a pane signs out and back in, and reads only what its user may", async ({ page }) => {
  await pane(page, "B").root.getByRole("button", { name: "ログアウト" }).click();
  const guest = pane(page, "(anonymous)");
  await expect(guest.role).toHaveText("role none");
  await expectText(guest.editor, /^$/);

  await guest.root.getByLabel("ログインする名前").fill("B");
  await guest.root.getByRole("button", { name: "ログイン" }).click();
  const b = pane(page, "B");
  await expect(b.role).toHaveText("role editor");
  await expectText(b.editor, /^Event Sourcing では/);
});

test("a group is never offered the owner role", async ({ page }) => {
  const a = pane(page, "A");
  await a.settings.click();
  const options = a.workspaceAccess.getByLabel("role of everyone").locator("option");
  await expect(options).toHaveText(["—", "viewer", "commenter", "annotator", "editor"]);
  await expect(a.workspaceAccess.getByLabel("role of A").locator("option")).toContainText(["owner"]);
});

test("a guest comments when everyone may, and stays the same guest after signing in and out", async ({ page }) => {
  const a = pane(page, "A");
  await page.getByRole("button", { name: "クライアントを追加" }).click();
  const guest = pane(page, "(anonymous)");
  const guestId = guest.root.getByText(/^ゲスト guest-/);
  const id = await guestId.textContent();

  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of everyone").selectOption("commenter");
  await expect(guest.role).toHaveText("role commenter");
  await expectText(guest.editor, seeded);

  await annotate(page, guest.editor, "ID");
  await guest.panel.getByRole("textbox", { name: "コメント" }).fill("ゲストのコメント");
  await guest.panel.getByRole("button", { name: "コメントを付ける" }).click();
  await expect(a.marks).toHaveCount(2, annotationArrives);
  await expect(guest.pending).toHaveText(/^pending 0/, annotationArrives);
  await expect(guest.root.getByText(/rejected/)).toHaveCount(0);

  await guest.root.getByLabel("ログインする名前").fill("C");
  await guest.root.getByRole("button", { name: "ログイン" }).click();
  await pane(page, "C").root.getByRole("button", { name: "ログアウト" }).click();
  await expect(pane(page, "(anonymous)").root.getByText(/^ゲスト guest-/)).toHaveText(id!);
});

test("a pending write shows faded and a pending removal struck through, until the server accepts them", async ({ page }) => {
  const a = pane(page, "A");
  await withLatency(a.root, 1500, async () => {
    await a.editor.click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type("！");
    await a.editor.blur();
    await expect(a.editor.locator('[data-status="pending"]')).toHaveText("！");
    await expect(a.editor.locator('[data-status="pending"]')).toHaveCount(0, annotationArrives);
  });

  await withLatency(a.root, 1500, async () => {
    await a.editor.click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Backspace");
    await a.editor.blur();
    await expect(a.editor.locator("s[data-status-only]")).toHaveText("！");
    await expectText(a.editor, /変わらない。$/);
    await expect(a.editor.locator("s[data-status-only]")).toHaveCount(0, annotationArrives);
  });
});

const typeAtEnd = async (page: Page, editor: Locator, text: string) => {
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text);
  await editor.blur();
};

test("a rejected write stays in the text, to be discarded or sent again once it is allowed", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of B").selectOption("commenter");
  await expect(b.role).toHaveText("role commenter");

  const rejected = b.editor.locator('[data-status="rejectedWrite"]');
  const toolbar = page.getByRole("toolbar", { name: "却下された編集" });
  await typeAtEnd(page, b.editor, "！");
  await expect(rejected).toHaveText("！");
  await expectText(b.editor, /変わらない。$/);
  // The buttons show in a popover while the rejected text is hovered.
  await expect(toolbar).toHaveCount(0);
  await rejected.hover();
  await expect(toolbar).toHaveAttribute("title", "却下: needs editor");
  // The buttons fill the popover inside its border, so the whole box can be pressed. Measured once the icons are
  // drawn and the popover has settled, as both change its size.
  await expect(toolbar.locator("svg")).toHaveCount(2);
  const gaps = async () => {
    const box = (await page.getByRole("tooltip").filter({ has: toolbar }).boundingBox())!;
    const retry = (await toolbar.getByRole("button", { name: "再送" }).boundingBox())!;
    const discard = (await toolbar.getByRole("button", { name: "取り消し" }).boundingBox())!;
    // Rounded to whole pixels, and `Math.abs` turns a rounded -0 into 0.
    return [box.width - 2 - retry.width - discard.width, box.height - 2 - retry.height].map((gap) => Math.abs(Math.round(gap)));
  };
  await expect.poll(gaps).toEqual([0, 0]);
  await page.mouse.move(0, 0);
  await expect(toolbar).toHaveCount(0);
  await b.editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Control+.");
  await expect(toolbar).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(rejected).toHaveCount(0);

  await typeAtEnd(page, b.editor, "？");
  await expect(rejected).toHaveText("？");
  await a.workspaceAccess.getByLabel("role of B").selectOption("editor");
  await expect(b.role).toHaveText("role editor");
  await rejected.hover();
  await toolbar.getByRole("button", { name: "再送" }).click();
  await expect(rejected).toHaveCount(0);
  await expectText(a.editor, /変わらない。？$/);
  await expectText(b.editor, /変わらない。？$/);
});

test("the text of a rejected removal is struck through, with the means to send it again or discard it", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of B").selectOption("commenter");
  await expect(b.role).toHaveText("role commenter");

  await b.editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Backspace");
  await b.editor.blur();
  const rejected = b.editor.locator('[data-status="rejected"]');
  const toolbar = page.getByRole("toolbar", { name: "却下された編集" });
  await expect(rejected).toHaveText("。");
  await expectText(b.editor, /変わらない。$/);
  await rejected.hover();
  await expect(toolbar.getByRole("button", { name: "再送" })).toBeVisible();
  await toolbar.getByRole("button", { name: "取り消し" }).click();
  await expect(b.editor.locator('[data-status="rejected"]')).toHaveCount(0);
});

/** On the first occurrence of `span`. */
const comment = async (page: Page, target: ReturnType<typeof pane>, span: string, text: string) => {
  await annotate(page, target.editor, span);
  await target.panel.getByRole("textbox", { name: "コメント" }).fill(text);
  await target.panel.getByRole("button", { name: "コメントを付ける" }).click();
};

test("an annotation shows as pending from when it is sent until the server accepts it", async ({ page }) => {
  const a = pane(page, "A");
  const pending = a.editor.locator('[data-state="pending"]');
  await withLatency(a.root, 300, async () => {
    // The seven commands of a comment take a round trip each, so the link stays pending for a few seconds.
    await comment(page, a, "ID", "送信中のコメント");
    await expect(pending).toHaveText("ID");
    await pending.hover();
    const tip = tooltip(page, "送信中");
    await expect(tip.getByTestId("annotation-status")).toHaveText("送信中");
    await expect(removeButtonOf(tip)).toHaveCount(0);
    // The comment's text shows from what the pane sent, before the server has stored it.
    await expect(tip.getByTestId("referent-summary")).toHaveText("送信中のコメント");
    await expect(pending).toHaveCount(0, annotationArrives);
  });
  await expect(a.marks).toHaveCount(2);
});

test("a rejected annotation shows in the text, to be sent again with its whole flow or discarded", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.settings.click();
  // A viewer only reads, so the comment is sent while offline and arrives after the role is lowered.
  const commentAsViewer = async (text: string) => {
    await annotate(page, b.editor, "ID");
    await b.panel.getByRole("textbox", { name: "コメント" }).fill(text);
    await b.toggle.click();
    await b.panel.getByRole("button", { name: "コメントを付ける" }).click();
    await a.workspaceAccess.getByLabel("role of B").selectOption("viewer");
    await b.toggle.click();
    await expect(b.role).toHaveText("role viewer");
  };

  await commentAsViewer("却下されるコメント");
  const rejected = b.editor.locator('[data-state="rejected"]');
  await expect(rejected).toHaveText("ID", annotationArrives);
  await rejected.hover();
  const toolbar = page.getByRole("toolbar", { name: "却下された注釈" });
  const tip = tooltip(page, "却下された注釈");
  await expect(tip.getByTestId("annotation-status")).toContainText("needs commenter");
  // The label and the text of the rejected comment show from its rejected commands.
  await expect(tip.getByText("コメント", { exact: true })).toBeVisible();
  await expect(tip.getByTestId("referent-summary")).toHaveText("却下されるコメント");
  await expect(tip.getByRole("button", { name: "詳細を開く" })).toHaveCount(0);
  await toolbar.getByRole("button", { name: "取り消し" }).click();
  await expect(rejected).toHaveCount(0);
  await expect(b.root.getByText(/rejected/)).toHaveCount(0);

  await a.workspaceAccess.getByLabel("role of B").selectOption("editor");
  await expect(b.role).toHaveText("role editor");
  await commentAsViewer("送り直すコメント");
  await expect(rejected).toHaveText("ID", annotationArrives);
  await a.workspaceAccess.getByLabel("role of B").selectOption("commenter");
  await expect(b.role).toHaveText("role commenter");
  await rejected.hover();
  await toolbar.getByRole("button", { name: "再送" }).click();
  await expect(rejected).toHaveCount(0);
  await expect(a.marks).toHaveCount(2, annotationArrives);
  await expect(b.marks).toHaveCount(2);
  await expect(b.root.getByText(/rejected/)).toHaveCount(0);
});

const openReferent = (root: Locator, label: string) => root.getByRole("button", { name: label, exact: true }).first().click();

const removeButtonOf = (root: Locator) => root.getByRole("button", { name: "注釈を削除" });

test("an annotation is removed from its tooltip, while the text is edited or only read, and its topic stays", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await annotate(page, a.editor, "コマンド");
  await a.panel.getByRole("button", { name: "「コマンド」を登録" }).click();
  await expect(b.marks).toHaveCount(2, annotationArrives);
  await expect(a.pending).toHaveText(/^pending 0/);

  await a.marks.filter({ hasText: "コマンド" }).hover();
  await removeButtonOf(tooltip(page, "コマンド")).click();
  await expect(a.marks).toHaveCount(1);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await expect(b.marks).toHaveCount(1, annotationArrives);
  await expect(b.root.getByRole("button", { name: "コマンド", exact: true })).toBeVisible();

  await b.editToggle.click();
  await expect(b.editor).toHaveAttribute("contenteditable", "false");
  await b.marks.first().hover();
  await removeButtonOf(tooltip(page, "Event Sourcing")).click();
  await expect(b.marks).toHaveCount(0);
  await expect(a.marks).toHaveCount(0, annotationArrives);
  await expectText(a.editor, seeded);
});

test("an annotation whose removal is rejected stays, told below the text, and goes once the removal is sent again", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of B").selectOption("commenter");
  await expect(b.role).toHaveText("role commenter");

  await b.marks.first().hover();
  await removeButtonOf(tooltip(page, "Event Sourcing")).click();
  const note = b.root.getByTestId("operation-rejected");
  await expect(note).toContainText("「注釈の削除」が却下されました", annotationArrives);
  await expect(b.marks).toHaveCount(1);
  await expect(a.marks).toHaveCount(1);

  await a.workspaceAccess.getByLabel("role of B").selectOption("editor");
  await expect(b.role).toHaveText("role editor");
  await note.getByRole("button", { name: "再送" }).click();
  await expect(note).toHaveCount(0);
  await expect(b.marks).toHaveCount(0);
  await expect(a.marks).toHaveCount(0, annotationArrives);
});

test("an annotation of which two users each removed an end shows on the middle for both", async ({ page }) => {
  const [a, b] = [pane(page, "A"), pane(page, "B")];
  const remove = async ({ editor }: ReturnType<typeof pane>, end: number) => {
    await select(editor, end - 1, end);
    await page.keyboard.press("Delete");
    await editor.blur();
  };
  await withLatency([a.root, b.root], 300, async () => {
    await remove(a, 1);
    await remove(b, "Event Sourcing".length);
    for (const { pending } of [a, b]) await expect(pending).toHaveText("pending 0", annotationArrives);
  });
  for (const { marks } of [a, b]) await expect(marks.first()).toHaveText("vent Sourcin");
});

test("a mention whose text is gone is removed from the detail view, once that is edited", async ({ page }) => {
  const a = pane(page, "A");
  await openReferent(a.root, "Event Sourcing");
  await expect(a.detail.getByText("「Event Sourcing」")).toBeVisible();
  await selectText(a.editor, "Event Sourcing");
  await page.keyboard.press("Delete");
  await a.editor.blur();
  const mention = a.detail.getByRole("listitem").filter({ hasText: "「(表示されていない範囲)」" });
  await expect(mention).toHaveCount(1);
  await expect(removeButtonOf(mention)).toHaveCount(0);
  await a.detail.getByRole("button", { name: "参照先を編集" }).click();
  await removeButtonOf(mention).click();
  await expect(mention).toHaveCount(0);
  await expect(a.pending).toHaveText("pending 0");
});

test("a relation stated by an annotation opens the side panel, which defines the inverse it lacks", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await openReferent(a.root, "一郎");
  const details = a.detail.getByTestId("editable-text").first();
  await a.detail.getByRole("button", { name: "参照先を編集" }).click();
  await expect(details).toBeEditable();
  await details.click();
  await page.keyboard.type("同僚の健");
  await details.blur();

  await annotate(page, details, "健");
  await a.panel.getByRole("textbox", { name: "関係" }).fill("同僚");
  await a.panel.getByRole("button", { name: "新しい関係「同僚」" }).click();
  await expect(a.panel.getByTestId("chosen-relation")).toHaveText("同僚 (新規)");
  await a.panel.getByRole("button", { name: "関連付ける", exact: true }).click();

  const side = a.root.getByRole("complementary", { name: "関係" });
  await expect(side.getByRole("heading")).toHaveText("「一郎」の関係");
  const list = side.getByTestId("relation-list");
  await expect(list).toContainText("一郎 -(同僚)-> 健", annotationArrives);
  await expect(list).toContainText("健 -(未定)-> 一郎");
  await expect(side.getByTestId("relation-map").locator('[data-testid="relation-edge"][data-undefined]')).toHaveCount(1);

  await openReferent(b.root, "健");
  await b.detail.getByRole("button", { name: "横に表示" }).click();
  const other = b.root.getByRole("complementary", { name: "関係" });
  await expect(other.getByTestId("relation-list")).toContainText("健 -(未定)-> 一郎", annotationArrives);

  await side.getByRole("button", { name: "対称な関係にする" }).click();
  await expect(list).toContainText("健 -(同僚)-> 一郎", annotationArrives);
  await expect(other.getByTestId("relation-list")).toContainText("健 -(同僚)-> 一郎", annotationArrives);
});

test("the map of the workspace over blood relations, layered by 親, draws the seeded family as a tree", async ({ page }) => {
  const a = pane(page, "A");
  await a.root.getByRole("button", { name: "関係性マップ" }).click();
  const map = a.root.getByRole("region", { name: "関係性マップ" });
  await map.getByLabel("血縁").check();
  await map.getByLabel("配置").selectOption({ label: "階層: 「親」を上に" });

  const node = (label: string) => map.getByTestId("relation-node").filter({ has: page.locator(`text=${label}`) });
  const y = async (label: string) => Number(await node(label).locator("circle").getAttribute("cy"));
  await expect(node("源一")).toHaveCount(1, annotationArrives);
  await expect(node("次郎")).toHaveCount(1, annotationArrives);
  // Friends are not blood relations.
  await expect(node("健")).toHaveCount(0);
  expect(await y("源一")).toBeLessThan(await y("一郎"));
  expect(await y("一郎")).toBeLessThan(await y("太郎"));
  expect(await y("太郎")).toBe(await y("次郎"));

  await node("太郎").click();
  await expect(a.detail.getByRole("heading", { name: "太郎" })).toBeVisible();
});

test("the map draws a mention that states no relation as a faint arrow, and leaves it out when asked", async ({ page }) => {
  const a = pane(page, "A");
  await a.root.getByRole("button", { name: "関係性マップ" }).click();
  const map = a.root.getByRole("region", { name: "関係性マップ" });
  const mention = map.locator('[data-testid="relation-edge"][data-kind="mention"]');
  await expect(mention).toHaveCount(1, annotationArrives);
  await expect(mention).toHaveAttribute("aria-label", "OSI参照モデル -(言及)-> TCP/IP");

  await map.getByLabel("注釈による参照も描く").uncheck();
  await expect(mention).toHaveCount(0);
  await expect(map.getByTestId("relation-node").filter({ has: page.locator("text=TCP/IP") })).toHaveCount(0);
});

test("the map leaves out the mentions a memo makes, and draws them when asked", async ({ page }) => {
  const a = pane(page, "A");
  await a.root.getByRole("button", { name: "関係性マップ" }).click();
  const map = a.root.getByRole("region", { name: "関係性マップ" });
  const mention = map.locator('[data-testid="relation-edge"][data-kind="mention"]');
  await expect(mention).toHaveCount(1, annotationArrives);

  await map.getByLabel("メモも描く").check();
  await expect(mention).toHaveCount(2);
  await expect(map.getByLabel("Learning notes -(言及)-> Event Sourcing")).toHaveCount(1);
  await map.getByLabel("メモも描く").uncheck();
  await expect(mention).toHaveCount(1);
});

test("the annotate panel searches every referent, starting from the selected text", async ({ page }) => {
  const a = pane(page, "A");
  await annotate(page, a.editor, "コマンド");
  const search = a.panel.getByRole("searchbox", { name: "参照先を検索" });
  await expect(search).toHaveValue("コマンド");
  await search.fill("太郎");
  const results = a.panel.getByRole("list", { name: "参照先を検索の結果" });
  await expect(results.getByRole("listitem")).toHaveCount(1);
  await results.getByRole("button", { name: "関連付ける", exact: true }).click();
  await a.marks.filter({ hasText: "コマンド" }).hover();
  await expect(tooltip(page, "太郎").getByText("太郎", { exact: true })).toBeVisible();
});

test("a relation added in the detail view shows in its list, and in the tooltip of a span that refers to it", async ({ page }) => {
  const a = pane(page, "A");
  await openReferent(a.root, "健");
  await a.detail.getByRole("button", { name: "参照先を編集" }).click();
  const form = a.detail.getByRole("group", { name: "関係を追加" });
  await form.getByRole("textbox", { name: "追加する関係" }).fill("友人");
  await form.getByRole("button", { name: "友人", exact: true }).click();
  await form.getByRole("searchbox", { name: "関係の相手を検索" }).fill("次郎");
  await form.getByRole("button", { name: "追加" }).click();
  await expect(a.detail.getByTestId("referent-relations")).toContainText("次郎", annotationArrives);

  await openReferent(a.root, "太郎");
  await a.detail.getByTestId("editable-text").first().locator("span[aria-expanded]").filter({ hasText: "健" }).hover();
  const tip = tooltip(page, "健");
  await expect(tip.getByTestId("referent-tip-relations")).toContainText("→ 友人 次郎");
  const pair = tip.getByTestId("referent-tip-pair");
  await expect(pair.getByRole("listitem")).toContainText("←");
  // Read until edited, it names the relation in place of its select.
  await expect(pair.getByTestId("relation-name")).toHaveText("友人");
  await expect(pair.getByRole("combobox", { name: "関係" })).toHaveCount(0);
  await pair.getByRole("button", { name: "関係を編集" }).click();
  await expect(pair.getByRole("combobox", { name: "関係" }).locator("option:checked")).toHaveText("友人");
  // Neither end is named: the tooltip is of 健, opened in the details of 太郎.
  await expect(pair.getByRole("listitem")).not.toContainText("太郎");
});

test("the tooltip of a span edits the relations between the referent whose details hold it and the one it refers to", async ({ page }) => {
  const a = pane(page, "A");
  await openReferent(a.root, "太郎");
  const details = a.detail.getByTestId("editable-text").first();
  await details.locator("span[aria-expanded]").filter({ hasText: "健" }).hover();
  const pair = tooltip(page, "健").getByTestId("referent-tip-pair");
  await expect(page.getByRole("region", { name: "「太郎」との関係" })).toHaveCount(1);
  await pair.getByRole("button", { name: "関係を編集" }).click();
  const relation = pair.getByRole("combobox", { name: "関係" });
  await expect(relation).toHaveCount(1, annotationArrives);
  await expect(relation.locator("option:checked")).toHaveText("友人");

  await relation.selectOption({ label: "兄弟" });
  await expect(relation.locator("option:checked")).toHaveText("兄弟", annotationArrives);
  await pair.getByRole("button", { name: "関係を削除" }).click();
  await expect(relation).toHaveCount(0, annotationArrives);
  await expect(pair.getByRole("button", { name: "関係を追加" })).toHaveCount(1);

  // Typing in the tooltip does not reach the text it belongs to.
  await pair.getByRole("button", { name: "関係を追加" }).click();
  await pair.getByRole("textbox", { name: "追加する関係" }).fill("友人");
  await pair.getByRole("button", { name: "友人", exact: true }).click();
  await pair.getByRole("button", { name: "追加", exact: true }).click();
  await expect(relation.locator("option:checked")).toHaveText("友人", annotationArrives);
  await expect(details).toHaveText("父は一郎、母は花子。弟に次郎がいる。大学で知り合った健とは今も付き合いがある。");
  await expect(a.detail.getByTestId("referent-relations")).toContainText("友人");
});

test("a comment promoted to a topic, then marked as a relation, labels a relation in a tooltip", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await annotate(page, a.editor, "ID");
  await a.panel.getByRole("textbox", { name: "コメント" }).fill("識別子のこと");
  await a.panel.getByRole("button", { name: "コメントを付ける" }).click();
  await a.marks.filter({ hasText: "ID" }).hover();
  await tooltip(page, "識別子のこと").getByRole("button", { name: "詳細を開く" }).click();
  const kind = a.detail.getByTestId("referent-kind");
  await expect(kind).toHaveText("コメント");

  await a.detail.getByRole("button", { name: "参照先を編集" }).click();
  await a.detail.getByRole("button", { name: "トピックにする" }).click();
  await expect(kind).toHaveText("トピック", annotationArrives);
  // Now a topic of the workspace, it is listed with the others, in the other pane too.
  await expect(b.root.getByRole("button", { name: "ID", exact: true })).toHaveCount(1, annotationArrives);
  await a.detail.getByRole("button", { name: "関係として使う" }).click();
  await expect(kind).toHaveText("トピック・関係", annotationArrives);
  await expect(a.detail.getByRole("button", { name: "関係として使う", exact: true })).toHaveCount(0);
  // Used nowhere yet, it is unmarked at once, and marked again.
  await a.detail.getByRole("button", { name: "関係として使うのをやめる" }).click();
  await expect(kind).toHaveText("トピック", annotationArrives);
  await a.detail.getByRole("button", { name: "関係として使う", exact: true }).click();
  await expect(kind).toHaveText("トピック・関係", annotationArrives);

  await openReferent(a.root, "太郎");
  await a.detail.getByTestId("editable-text").first().locator("span[aria-expanded]").filter({ hasText: "健" }).hover();
  const pair = tooltip(page, "健").getByTestId("referent-tip-pair");
  await pair.getByRole("button", { name: "関係を編集" }).click();
  await pair.getByRole("button", { name: "関係を追加" }).click();
  await pair.getByRole("textbox", { name: "追加する関係" }).fill("ID");
  await pair.getByRole("button", { name: "ID", exact: true }).click();
  await pair.getByRole("button", { name: "追加", exact: true }).click();
  await expect(pair.getByRole("combobox", { name: "関係" }).locator("option:checked")).toHaveText(["友人", "ID"], annotationArrives);
});

test("a relation in use is unmarked only once the links that use it, listed in a dialog, are removed", async ({ page }) => {
  const a = pane(page, "A");
  await openReferent(a.root, "分野");
  await a.detail.getByRole("button", { name: "参照先を編集" }).click();
  const kind = a.detail.getByTestId("referent-kind");
  await expect(kind).toHaveText("トピック・関係");
  await a.detail.getByRole("button", { name: "関係として使うのをやめる" }).click();

  const dialog = page.getByRole("dialog", { name: "関係の解除" });
  const uses = dialog.getByTestId("relation-uses");
  await expect(uses).toContainText("OSI参照モデル -(分野)-> ネットワーク技術");
  const unmark = dialog.getByRole("button", { name: "関係として使うのをやめる" });
  await expect(unmark).toBeDisabled();
  await uses.getByRole("button", { name: "削除" }).click();
  await expect(unmark).toBeEnabled(annotationArrives);
  await unmark.click();
  await expect(dialog).toBeHidden();
  await expect(kind).toHaveText("トピック", annotationArrives);
});

test("an operation rejected from its button shows beside it and in a toast, and succeeds once sent again", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of B").selectOption("commenter");
  await expect(b.role).toHaveText("role commenter");

  await openReferent(b.root, "健");
  await b.detail.getByRole("button", { name: "参照先を編集" }).click();
  const kind = b.detail.getByTestId("referent-kind");
  await b.detail.getByRole("button", { name: "関係として使う", exact: true }).click();
  const note = b.detail.getByTestId("operation-rejected");
  await expect(note).toContainText("「関係として使う」が却下されました", annotationArrives);
  await expect(note).toContainText("needs annotator");
  await expect(kind).toHaveText("トピック");

  const toast = page.getByRole("region", { name: "通知" }).getByRole("status").filter({ hasText: "Client B" });
  await expect(toast).toContainText("「関係として使う」が却下されました");
  await expect(toast).toContainText("needs annotator");

  await a.workspaceAccess.getByLabel("role of B").selectOption("editor");
  await expect(b.role).toHaveText("role editor");
  await note.getByRole("button", { name: "再送" }).click();
  await expect(kind).toHaveText("トピック・関係", annotationArrives);
  await expect(note).toHaveCount(0);
  await toast.getByRole("button", { name: "取り消し" }).click();
  await expect(toast).toHaveCount(0);
});

test("a relation whose change is rejected is shown as it was", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of B").selectOption("commenter");
  await expect(b.role).toHaveText("role commenter");

  await openReferent(b.root, "健");
  await b.detail.getByRole("button", { name: "参照先を編集" }).click();
  const relation = b.detail.getByTestId("referent-relations").getByRole("combobox", { name: "関係" }).first();
  await expect(relation.locator("option:checked")).toHaveText("友人", annotationArrives);
  await relation.selectOption({ label: "兄弟" });
  await expect(b.detail.getByTestId("operation-rejected")).toHaveCount(1, annotationArrives);
  await expect(relation.locator("option:checked")).toHaveText("友人");
  await expect(relation).toHaveValue(await relation.locator("option", { hasText: "友人" }).getAttribute("value") ?? "");
});

test("toasts stack beside the notice icon, spread once clicked, and are put away and brought out by the icon", async ({ page }) => {
  await page.clock.install();
  const a = pane(page, "A");
  const b = pane(page, "B");
  const notices = page.getByRole("region", { name: "通知" });
  const icon = notices.getByTestId("notification-icon");
  await expect(icon).toHaveAccessibleName("通知");
  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of B").selectOption("commenter");
  await expect(b.role).toHaveText("role commenter");
  for (const name of ["健", "次郎"]) {
    await openReferent(b.root, name);
    await b.detail.getByRole("button", { name: "参照先を編集" }).click();
    await b.detail.getByRole("button", { name: "関係として使う", exact: true }).click();
    await expect(b.detail.getByTestId("operation-rejected")).toHaveCount(1, annotationArrives);
  }

  const stack = notices.getByTestId("toast-stack");
  await expect(icon).toHaveAccessibleName("通知があります (2 件)");
  // Stacked, only the newest is read out; hovering keeps it stacked, and a click spreads it.
  await expect(stack.getByRole("status")).toHaveCount(1);
  await stack.hover();
  await expect(stack).not.toHaveAttribute("data-expanded");
  await stack.click({ position: { x: 20, y: 10 } });
  await expect(stack).toHaveAttribute("data-expanded");
  await expect(stack.getByRole("status")).toHaveCount(2);

  // Left, the period starts anew and ends with the toasts put away; the icon stays.
  await page.mouse.click(0, 0);
  await page.mouse.move(0, 0);
  await expect(stack).not.toHaveAttribute("data-expanded");
  await page.clock.fastForward(9000);
  await expect(stack).toHaveCount(0);
  await icon.click();
  await expect(stack).toBeVisible();
  await icon.click();
  await expect(stack).toHaveCount(0);
  await icon.click();
  await stack.click({ position: { x: 20, y: 10 } });
  await stack.getByRole("button", { name: "取り消し" }).first().click();
  // Closing one keeps the stack spread.
  await expect(stack).toHaveAttribute("data-expanded");
  await expect(stack.getByRole("status")).toHaveCount(1);
  await stack.getByRole("button", { name: "取り消し" }).first().click();
  await expect(icon).toHaveAccessibleName("通知");
  await expect(stack).toHaveCount(0);
});

test("a pane switched to reading hides the means of editing, while the detail view is edited on its own", async ({ page }) => {
  const a = pane(page, "A");
  await openReferent(a.root, "太郎");
  // The detail view is read until it is edited, whatever the mode of the pane.
  const details = a.detail.getByTestId("editable-text").first();
  await expect(details).toHaveAttribute("contenteditable", "false");
  await expect(a.detail.getByRole("button", { name: "関係として使う", exact: true })).toHaveCount(0);
  await expect(a.detail.getByRole("group", { name: "関係を追加" })).toHaveCount(0);
  await expect(a.detail.getByTestId("referent-relations").getByRole("combobox")).toHaveCount(0);

  await expect(a.editToggle).toHaveAccessibleName("ペインの編集を終える");
  await a.editToggle.click();
  await expect(a.editToggle).toHaveAccessibleName("ペインを編集");
  await expect(a.editToggle).toHaveAttribute("aria-pressed", "false");
  await expect(a.editor).toHaveAttribute("contenteditable", "false");

  await a.detail.getByRole("button", { name: "参照先を編集" }).click();
  await expect(details).toHaveAttribute("contenteditable", "plaintext-only");
  await expect(a.detail.getByRole("button", { name: "関係として使う", exact: true })).toBeVisible();
  await expect(a.detail.getByRole("group", { name: "関係を追加" })).toBeVisible();
  await expect(a.detail.getByTestId("referent-relations").getByRole("combobox").first()).toBeVisible();
  await a.detail.getByRole("button", { name: "参照先の編集を終える" }).click();
  await expect(details).toHaveAttribute("contenteditable", "false");
  await expect(a.detail.getByRole("group", { name: "関係を追加" })).toHaveCount(0);

  // The selection menu of a text being read still annotates, and switches the mode of what the text is in.
  await annotate(page, a.editor, "ID");
  await expect(a.panel.getByRole("button", { name: "「ID」を登録" })).toBeEnabled();
  await a.panel.getByRole("button", { name: "閉じる" }).click();
  await selectText(a.editor, "ID");
  await menuOf(page).getByRole("button", { name: "ペインを編集" }).click();
  await expect(a.editor).toHaveAttribute("contenteditable", "plaintext-only");
  await expect(details).toHaveAttribute("contenteditable", "false");
  await selectText(details, "健");
  await menuOf(page).getByRole("button", { name: "参照先を編集" }).click();
  await expect(details).toHaveAttribute("contenteditable", "plaintext-only");
});

test("a viewer only reads: the pane cannot be switched to editing, and no part offers to be edited", async ({ page }) => {
  const a = pane(page, "A");
  const b = pane(page, "B");
  await a.settings.click();
  await a.workspaceAccess.getByLabel("role of B").selectOption("viewer");
  await expect(b.role).toHaveText("role viewer");

  await expect(b.editToggle).toHaveCount(0);
  await expect(b.editor).toHaveAttribute("contenteditable", "false");
  await selectText(b.editor, "ID");
  await expect(menuOf(page)).toHaveCount(0);
  await b.marks.first().hover();
  await expect(tooltip(page, "Event Sourcing").getByTestId("referent-summary")).toBeVisible();
  await expect(removeButtonOf(page.getByRole("tooltip"))).toHaveCount(0);
  await openReferent(b.root, "太郎");
  await expect(b.detail.getByTestId("editable-text").first()).toHaveAttribute("contenteditable", "false");
  await expect(b.detail.getByRole("button", { name: "参照先を編集" })).toHaveCount(0);
  await b.detail.getByTestId("editable-text").first().locator("span[aria-expanded]").filter({ hasText: "健" }).hover();
  const pair = tooltip(page, "健").getByTestId("referent-tip-pair");
  await expect(pair.getByTestId("relation-name")).toHaveText("友人");
  await expect(pair.getByRole("button", { name: "関係を編集" })).toHaveCount(0);
});
