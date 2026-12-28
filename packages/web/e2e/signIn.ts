import type { Page } from "@playwright/test";

/** Opens the top page and signs in as the user of development `name`, who begins with samples of their own. */
export const signIn = async (page: Page, name: string): Promise<void> => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "名前" }).fill(name);
  await page.getByRole("button", { name: "サインイン", exact: true }).click();
};
