import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import { expect, fireEvent, screen, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

import { BlockToolbar } from "./document/BlockToolbar";
import { EditableText } from "./editable/EditableText";
import { sampleShown } from "./editable/sampleShown";
import { textBoxClass, TextRuns } from "./editable/TextRuns";
import { RestoreButton } from "./history/RestoreButton";
import { addSectionIcon, addTextIcon, headingIcon } from "./icon/names";
import { EditMode } from "./EditScope";
import { IconButton } from "./IconButton";
import { iconButtonClass } from "./iconButtonClass";
import type { Operation } from "./operation";
import { TextTip } from "./TextTip";
import { contentToolbarClass, structureToolbarClass } from "./toolbarClass";

const noOperation: Operation = { send: () => {}, status: () => undefined };
const sentence = "朝は晴れていて、昼から雨が降り、夜には星が見えた。";

const popovers: readonly { name: string; view: () => JSX.Element }[] = [
  {
    name: "選択範囲",
    view: () => (
      <EditMode label="詳細" writable initial>
        <EditableText {...sampleShown.settled} status={undefined} tip={() => null} onEdit={() => {}} onAnnotate={() => {}} />
      </EditMode>
    ),
  },
  {
    name: "差分で削除されたテキスト",
    view: () => (
      <div class={textBoxClass}>
        <TextRuns shown={sampleShown.removedOfDiff}
          tip={() => null}
          removedActions={{
            offered: () => true,
            content: () => <RestoreButton steps={[]} operation={noOperation} label="テキストを元に戻す" />,
          }}
        />
      </div>
    ),
  },
  {
    name: "差分で削除されたブロック",
    view: () => (
      <BlockToolbar class="pl-2 border-l-2 border-accent outline-none"
        enabled
        focusable
        toolbarClass={contentToolbarClass}
        actions={<RestoreButton steps={[]} operation={noOperation} label="ブロックを元に戻す" />}
      >
        <p class={textBoxClass}>{sentence}</p>
      </BlockToolbar>
    ),
  },
  {
    name: "却下された編集",
    view: () => <div class={textBoxClass}><TextRuns shown={sampleShown.rejectedRemoval} tip={() => null} /></div>,
  },
  {
    name: "ブロックの構造",
    view: () => (
      <BlockToolbar class="outline-none"
        enabled
        focusable
        toolbarClass={structureToolbarClass}
        actions={(
          <>
            <IconButton class={iconButtonClass}
              icon={headingIcon}
              label="見出し"
              onApply={() => {}}
            />
            <IconButton class={iconButtonClass}
              icon={addTextIcon}
              label="直前にテキストを追加"
              onApply={() => {}}
            />
            <IconButton class={iconButtonClass}
              icon={addSectionIcon}
              label="直前にセクションを追加"
              onApply={() => {}}
            />
          </>
        )}
      >
        <p class={textBoxClass}>{sentence}</p>
      </BlockToolbar>
    ),
  },
  {
    name: "説明",
    view: () => (
      <p class={textBoxClass}>
        朝は
        <TextTip tip="雲がほとんどない天気">晴れ</TextTip>
        ていた。
      </p>
    ),
  },
];

// On a page of documents `play` does not run, so the popovers would be closed.
export default { tags: ["!autodocs"] } satisfies Meta;

export const AllOpen: StoryObj = {
  render: () => (
    <dl class="pt-12 flex flex-col gap-12">
      <For each={popovers}>
        {({ name, view }) => (
          <div class="grid items-baseline grid-cols-[14rem_1fr]">
            <dt class="text-sm text-dim">{name}</dt>
            <dd>{view()}</dd>
          </div>
        )}
      </For>
    </dl>
  ),
  play: async ({ canvas, canvasElement }) => {
    // A real pointer or focus would leave one popover as it opens the next.
    for (const text of canvasElement.querySelectorAll("[data-pinnable], [aria-expanded]")) await fireEvent.pointerEnter(text);
    for (const block of canvasElement.querySelectorAll("[data-block]")) await fireEvent.focusIn(block);
    const text = await canvas.findByTestId("editable-text");
    const range = document.createRange();
    await waitFor(() => expect(text.firstChild).not.toBeNull());
    range.selectNodeContents(text);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
    await waitFor(() => expect(screen.getAllByRole("toolbar")).toHaveLength(5));
    await expect(screen.getAllByRole("tooltip")).toHaveLength(2);
  },
};
