import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

import { me, other } from "./undoScene";
import { states, UndoStates } from "./UndoStates";
import { UndoWithAnother } from "./UndoWithAnother";

export default { tags: ["!autodocs"], parameters: { layout: "fullscreen" } } satisfies Meta;

/** To try an undo while another user changes the same memo. */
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

    const hints = () => canvas.queryAllByTestId("next-hint").map((hint) => hint.textContent);
    const enter = () => within(planned()!).getByRole("button", { name: /Enter/ });

    // Longer, shorter, then dropped.
    await userEvent.click(text);
    await undo();
    await waitFor(() => expect(planned()).toHaveTextContent("1 件の操作を取り消す"));
    await undo();
    await waitFor(() => expect(planned()).toHaveTextContent("2 件の操作を取り消す"));
    await expect(enter()).toHaveTextContent("2 件の undo を適用");
    await expect(planned()).not.toHaveTextContent("ほかの変更");
    await waitFor(() => expect(hints()).toEqual(["Ctrl+Z"]));
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await waitFor(() => expect(planned()).toHaveTextContent("1 件の操作を取り消す"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(planned()).toBeNull());
    await expect(theirs.getByText(/青いもの/)).toBeVisible();

    // What others change shows at once, and what shows is applied.
    await undo();
    await undo();
    await undo();
    await waitFor(() => expect(planned()).toHaveTextContent("3 件の操作を取り消す"));
    await act("新しいトピックに書き込む");
    await act("文の途中に入力する");
    await waitFor(() => expect(planned()!.querySelector("[data-interim]")).toHaveTextContent("【相手】"), { timeout: 5000 });
    await expect(within(planned()!).getAllByText("確認中に入ったほかの変更があります")).toHaveLength(1);
    await expect(within(planned()!).getByRole("status")).toHaveTextContent("確認中に入ったほかの変更があります");
    await act("追加されたブロックを消す");
    await waitFor(() => expect(planned()!.querySelector("del[data-interim]")).toHaveTextContent("赤いものも青いものもある。"), { timeout: 5000 });
    await waitFor(() => expect(planned()).toHaveTextContent("2 件の操作を取り消す"), { timeout: 5000 });
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(planned()).toBeNull());
    await waitFor(() => expect(theirs.queryByText(/青いもの/)).toBeNull());
    // The topic was written in, so only its annotation went.
    await waitFor(() => expect(theirs.getByText(/リンゴは木/)).toBeVisible());

    // What is typed goes nowhere, and the caret comes back to where it was.
    const sentence = mine.getByText(/リンゴは木/).closest<HTMLElement>("[contenteditable]")!;
    await userEvent.click(sentence);
    document.getSelection()!.collapse(sentence.querySelector("span")!.firstChild, 3);
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await waitFor(() => expect(planned()).toHaveTextContent("1 件の操作を復元する"));
    await userEvent.keyboard("と");
    await expect(planned()).toHaveTextContent("1 件の操作を復元する");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(planned()).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(sentence));
    await expect(document.getSelection()!.anchorOffset).toBe(3);
    await expect(sentence).not.toHaveTextContent("と");
  },
};

/** What an open plan looks like in each state, one beside the other. */
export const States: StoryObj = {
  render: () => <UndoStates />,
  play: async ({ canvas }) => {
    for (const { name, told, marked } of states) {
      const state = within(await canvas.findByRole("region", { name }, { timeout: 10_000 }));
      await waitFor(() => expect(state.getByRole("status")).toHaveTextContent(told), { timeout: 10_000 });
      await expect(state.queryByTestId("operation-rejected")).toBeNull();
      await waitFor(() => expect([...state.getByRole("region", { name: "適用前の確認" }).querySelectorAll("ins, del")].map(({ textContent }) => textContent)).toEqual(
        expect.arrayContaining([...(marked ?? [])])));
    }
  },
};
