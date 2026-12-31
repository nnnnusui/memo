import { For } from "solid-js";
import { expect } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

import { sampleShown } from "./sampleShown";
import { TextRuns, type Shown } from "./TextRuns";
import { StyleTextBox } from "../style/StyleTextBox";

const removals: readonly { name: string; shown: Shown }[] = [
  { name: "削除する前", shown: sampleShown.settled },
  { name: "送信中の削除", shown: sampleShown.removing },
  { name: "却下された削除", shown: sampleShown.rejectedRemoval },
  { name: "却下された書き込み", shown: sampleShown.rejectedWrite },
  { name: "差分の削除", shown: sampleShown.removedOfDiff },
  { name: "差分の削除（改行を含む）", shown: sampleShown.removedLineOfDiff },
];

const meta = { component: TextRuns } satisfies Meta<typeof TextRuns>;
export default meta;

export const Removals: StoryObj = {
  render: () => (
    <dl class="grid items-baseline grid-cols-[max-content_1fr] gap-x-6">
      <For each={removals}>
        {({ name, shown }) => (
          <>
            <dt class="text-sm text-dim">{name}</dt>
            <StyleTextBox as="dd"><TextRuns shown={shown} tip={() => null} /></StyleTextBox>
          </>
        )}
      </For>
    </dl>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll("dd")).toHaveLength(removals.length);
    for (const each of canvasElement.querySelectorAll("dd")) await expect(each).toHaveTextContent("昼から雨が降り、");
  },
};
