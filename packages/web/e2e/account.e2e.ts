import { expect, type Page } from "@playwright/test";

import { signIn } from "./signIn";
import { samplesStored, test } from "./test";
import { expectText } from "./text";

const editorOf = (page: Page) =>
  page.getByRole("article", { name: "メモ" }).locator("[data-testid=text-block]:not([data-heading])").first().getByTestId("editable-text");

const menuOf = async (page: Page, name: string) => {
  await page.getByRole("button", { name, exact: true }).click();
  return page.getByRole("dialog", { name });
};

const loginOf = (page: Page) => page.getByRole("button", { name: "サインイン", exact: true });

/** Waits until the sample memo shows and can be edited. */
const opened = async (page: Page) => {
  await expect(editorOf(page)).toBeVisible(samplesStored);
  await expect(editorOf(page)).toBeEditable();
};

test("a user finds the same workspace on another device, and an edit on one shows on the other", async ({ page, browser, baseURL }) => {
  const name = crypto.randomUUID();
  await signIn(page, name);
  await opened(page);
  const other = await (await browser.newContext({ baseURL: baseURL! })).newPage();
  await signIn(other, name);
  await opened(other);

  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("別の端末へ");
  await editorOf(page).blur();
  await expectText(editorOf(other), /別の端末へ$/);

  // Each device lists the other, and signs it out.
  const account = await menuOf(page, "アカウント");
  const devices = account.getByRole("region", { name: "サインイン中の端末" });
  await expect(devices.getByRole("listitem")).toHaveCount(2);
  await devices.getByRole("button", { name: "サインアウトさせる" }).click();
  await expect(devices.getByRole("listitem")).toHaveCount(1);
  await expect(loginOf(other)).toBeVisible();
  await expect(other.getByRole("status")).toHaveText("サインインが終了しました。");
  await expect(editorOf(page)).toBeVisible();
  await other.context().close();
});

test("signing out shows the login, and stays so after a reload", async ({ page }) => {
  await signIn(page, crypto.randomUUID());
  await opened(page);
  await page.reload();
  await opened(page);
  await (await menuOf(page, "アカウント")).getByRole("button", { name: "サインアウト", exact: true }).click();
  await expect(loginOf(page)).toBeVisible();
  await page.reload();
  await expect(loginOf(page)).toBeVisible();
});

test("a workspace shared with a user joins their list, and leaves it when the role is taken back", async ({ page, browser, baseURL }) => {
  await signIn(page, crypto.randomUUID());
  await opened(page);
  const guest = await (await browser.newContext({ baseURL: baseURL! })).newPage();
  await signIn(guest, crypto.randomUUID());
  await opened(guest);
  const id = await (await menuOf(guest, "アカウント")).getByTestId("user-id").innerText();
  await guest.keyboard.press("Escape");

  // Another workspace, so that the two are told apart by name.
  const workspaces = await menuOf(page, "ワークスペース");
  await workspaces.getByRole("textbox").fill("共有ノート");
  await workspaces.getByRole("button", { name: "作成" }).click();
  await expect(page.getByRole("button", { name: "ワークスペース", exact: true })).toHaveText("共有ノート");
  const sharing = await menuOf(page, "共有");
  await sharing.getByRole("textbox", { name: "付与するユーザー" }).fill(id);
  await sharing.getByRole("button", { name: "付与" }).click();

  const listed = (await menuOf(guest, "ワークスペース")).getByRole("button", { name: "共有ノート" });
  await listed.click();
  await expect(guest.getByRole("button", { name: "ワークスペース", exact: true })).toHaveText("共有ノート");
  await sharing.getByRole("button", { name: `revoke ${id}` }).click();
  await expect(guest.getByRole("button", { name: "ワークスペース", exact: true })).toHaveText("Learning");
  await guest.context().close();
});

test("a login that failed is told once", async ({ page }) => {
  await page.goto("/?login=failed");
  await expect(page.getByRole("status")).toContainText("サインインできませんでした");
  expect(new URL(page.url()).search).toBe("");
});
