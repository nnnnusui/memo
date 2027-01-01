import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

import { me, other, UndoWithAnother } from "./UndoWithAnother";

export default { tags: ["!autodocs"], parameters: { layout: "fullscreen" } } satisfies Meta;

/** To try an undo while another user changes the same memo, with a look at it first or at once. */
export const WithAnother: StoryObj = { render: () => <UndoWithAnother /> };

/** Plays as it opens. */
export const Confirmed: StoryObj = {
  render: () => <UndoWithAnother />,
  play: async ({ canvas }) => {
    const mine = within(await canvas.findByRole("region", { name: me }, { timeout: 10_000 }));
    const theirs = within(canvas.getByRole("region", { name: other }));
    const act = async (name: string) => userEvent.click(await canvas.findByRole("button", { name }));
    const planned = () => canvas.queryByRole("region", { name: "適用前の確認" });
    const undo = () => userEvent.keyboard("{Control>}z{/Control}");
    await waitFor(() => expect(theirs.getByText(/青いもの/)).toBeVisible(), { timeout: 5000 });
    const text = await mine.findByText(/青いもの/);

    // Longer, shorter, then dropped.
    await userEvent.click(text);
    await undo();
    await waitFor(() => expect(planned()).toHaveTextContent("1 件の操作を元に戻す"));
    await undo();
    await waitFor(() => expect(planned()).toHaveTextContent("2 件の操作を元に戻す"));
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await waitFor(() => expect(planned()).toHaveTextContent("1 件の操作を元に戻す"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(planned()).toBeNull());
    await expect(theirs.getByText(/青いもの/)).toBeVisible();

    // What others change is told, and is applied only once it was seen.
    await undo();
    await undo();
    await undo();
    await waitFor(() => expect(planned()).toHaveTextContent("3 件の操作を元に戻す"));
    await act("新しいトピックに書き込む");
    await act("追加されたブロックを消す");
    await waitFor(() => expect(planned()).toHaveTextContent("内容が変わりました"), { timeout: 5000 });
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(planned()).not.toHaveTextContent("内容が変わりました"));
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(planned()).toBeNull());
    await waitFor(() => expect(theirs.queryByText(/青いもの/)).toBeNull());
    // The topic was written in, so only its annotation went.
    await waitFor(() => expect(theirs.getByText(/リンゴは木に/)).toBeVisible());

    // An edit goes on where the caret was.
    const sentence = mine.getByText(/リンゴは木に/).closest<HTMLElement>("[contenteditable]")!;
    await userEvent.click(sentence);
    document.getSelection()!.collapse(sentence.querySelector("span")!.firstChild, 3);
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await waitFor(() => expect(planned()).toHaveTextContent("1 件の操作をやり直す"));
    await userEvent.keyboard("と");
    await waitFor(() => expect(planned()).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(sentence));
    await expect(document.getSelection()!.anchorOffset).toBe(3);
  },
};
