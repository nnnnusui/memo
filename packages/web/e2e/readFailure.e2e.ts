import { expect, type Page } from "@playwright/test";

import { signIn } from "./signIn";
import { samplesStored, test } from "./test";
import { expectText } from "./text";

/** Fails every request that asks for `topic`, until the returned function is called. */
const breakTopics = async (page: Page, broken: (topic: string) => boolean) => {
  let failing = true;
  await page.route(/\/api\/(subscribe|read)$/, async (route) => {
    const { topics } = route.request().postDataJSON() as { topics: string[] };
    if (failing && topics.some(broken)) await route.fulfill({ status: 500 });
    else await route.fallback();
  });
  return () => {
    failing = false;
  };
};

const toastOf = (page: Page) => page.getByTestId("toast-stack").getByRole("status").filter({ hasText: "最新の内容を読み込めません" });

const noteWait = { timeout: 15_000 };

test("a text that cannot be read says so in its place and in a toast, until reading it again succeeds", async ({ page }) => {
  await signIn(page, crypto.randomUUID());
  const memo = page.getByRole("article", { name: "メモ" });
  const editor = memo.locator("[data-testid=text-block]:not([data-heading])").first().getByTestId("editable-text");
  await expect(editor).toBeVisible(samplesStored);
  await expectText(editor, /^Event Sourcing では/);

  // From here on no text can be read but those the memo holds already.
  const mend = await breakTopics(page, (topic) => topic.startsWith("textChunk:"));
  await page.getByRole("region", { name: "トピック" }).getByRole("button", { name: "太郎", exact: true }).click();
  const detail = page.getByRole("article", { name: "参照先の詳細" });
  const note = detail.getByTestId("read-failed");
  await expect(note).toBeVisible(noteWait);
  await expect(toastOf(page)).toBeVisible();
  await expect(memo.getByTestId("read-failed")).toHaveCount(0);
  await expectText(editor, /^Event Sourcing では/);

  // One more failure tells of it anew.
  await note.getByRole("button", { name: "再読み込み" }).click();
  await expect(note).toBeVisible(noteWait);
  await expect(page.getByTestId("toast-stack").getByRole("status")).toHaveCount(1);

  mend();
  await toastOf(page).getByRole("button", { name: "再読み込み" }).click();
  await expectText(detail.getByTestId("editable-text").first(), /^父は一郎/);
  await expect(note).toHaveCount(0);
  await expect(toastOf(page)).toHaveCount(0);
});

test("dismissing a failed read hides the note and the toast, and the text still comes once it can be read", async ({ page }) => {
  await signIn(page, crypto.randomUUID());
  await expect(page.getByRole("article", { name: "メモ" }).getByTestId("editable-text").first()).toBeEditable(samplesStored);
  const mend = await breakTopics(page, (topic) => topic.startsWith("textChunk:"));
  await page.getByRole("region", { name: "トピック" }).getByRole("button", { name: "太郎", exact: true }).click();
  const detail = page.getByRole("article", { name: "参照先の詳細" });
  await expect(detail.getByTestId("read-failed")).toBeVisible(noteWait);
  await toastOf(page).getByRole("button", { name: "閉じる" }).click();
  await expect(detail.getByTestId("read-failed")).toHaveCount(0);
  await expect(toastOf(page)).toHaveCount(0);
  mend();
  await expectText(detail.getByTestId("editable-text").first(), /^父は一郎/);
});
