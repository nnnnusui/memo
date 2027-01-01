import type { JSX } from "@solidjs/web";
import { For, onSettled } from "solid-js";
import { expect, fireEvent, screen, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

import { BlockToolbars } from "./document/BlockToolbars";
import { EditableText } from "./editable/EditableText";
import { sampleShown } from "./editable/sampleShown";
import { TextRuns } from "./editable/TextRuns";
import { createFocusTree, FocusTreeContext } from "./focus";
import { RestoreButton } from "./history/RestoreButton";
import { addSectionIcon, addTextIcon, headingIcon } from "./icon/names";
import { EditMode } from "./EditScope";
import { IconButton } from "./IconButton";
import { StyleTextBox } from "./style/StyleTextBox";
import { StyleIconButton } from "./style/StyleIconButton";
import type { Operation } from "./operation";
import { KeyGuideContext } from "./keyGuide";
import { RovingFocus } from "./rovingFocus";
import { TextTip } from "./TextTip";

const noOperation: Operation = { send: () => {}, hold: () => "", drop: () => {}, status: () => undefined };
const sentence = "朝は晴れていて、昼から雨が降り、夜には星が見えた。";

const popovers: readonly { name: string; view: () => JSX.Element }[] = [
  {
    name: "選択範囲",
    view: () => (
      <EditMode label="詳細" writable initial>
        <EditableText {...sampleShown.settled} status={undefined} tip={() => null} onEdit={(base) => base} onAnnotate={() => {}} />
      </EditMode>
    ),
  },
  {
    name: "差分で削除されたテキスト",
    view: () => (
      <StyleTextBox>
        <TextRuns shown={sampleShown.removedOfDiff}
          tip={() => null}
          removedActions={{
            offered: () => true,
            content: () => <RestoreButton steps={[]} operation={noOperation} label="テキストを元に戻す" />,
          }}
        />
      </StyleTextBox>
    ),
  },
  {
    name: "差分で削除されたブロック",
    view: () => (
      <BlockToolbars class="pl-2 border-l-2 border-accent outline-none"
        enabled
        focusable="tab"
        above={() => <RestoreButton steps={[]} operation={noOperation} label="ブロックを元に戻す" />}
      >
        <StyleTextBox as="p">{sentence}</StyleTextBox>
      </BlockToolbars>
    ),
  },
  {
    name: "却下された編集",
    view: () => <StyleTextBox><TextRuns shown={sampleShown.rejectedRemoval} tip={() => null} /></StyleTextBox>,
  },
  {
    name: "ブロックの構造",
    view: () => (
      <BlockToolbars class="outline-none"
        enabled
        above={() => (
          <>
            <RovingFocus.Item as={[StyleIconButton, IconButton]}
              value="heading"
              icon={headingIcon}
              label="見出し"
              onApply={() => {}}
            />
            <RovingFocus.Item as={[StyleIconButton, IconButton]}
              value="addText"
              icon={addTextIcon}
              label="直前にテキストを追加"
              onApply={() => {}}
            />
            <RovingFocus.Item as={[StyleIconButton, IconButton]}
              value="addSection"
              icon={addSectionIcon}
              label="直前にセクションを追加"
              onApply={() => {}}
            />
          </>
        )}
        below={() => (
          <RovingFocus.Item as={[StyleIconButton, IconButton]}
            value="addText"
            icon={addTextIcon}
            label="直後にテキストを追加"
            onApply={() => {}}
          />
        )}
      >
        <StyleTextBox as="p">{sentence}</StyleTextBox>
      </BlockToolbars>
    ),
  },
  {
    name: "説明",
    view: () => (
      <StyleTextBox as="p">
        朝は
        <TextTip tip="雲がほとんどない天気">晴れ</TextTip>
        ていた。
      </StyleTextBox>
    ),
  },
];

/** Has a tree of its own with the focus kept in the first element, as the page has one focus for all. */
const Focused = (p: { children: JSX.Element }) => {
  const tree = createFocusTree<HTMLElement>();
  let holder: HTMLElement | undefined;
  onSettled(() => {
    const first = holder?.firstElementChild;
    if (first instanceof HTMLElement) tree.moveTo(first);
  });
  return (
    <FocusTreeContext value={tree}>
      <div ref={(element) => (holder = element)}>{p.children}</div>
    </FocusTreeContext>
  );
};

// On a page of documents `play` does not run, so the popovers would be closed.
export default { tags: ["!autodocs"] } satisfies Meta;

export const AllOpen: StoryObj = {
  render: () => (
    <dl class="pt-12 flex flex-col gap-12">
      <For each={popovers}>
        {({ name, view }) => (
          <div class="grid items-baseline grid-cols-[14rem_1fr]">
            <dt class="text-sm text-dim">{name}</dt>
            <dd><Focused>{view()}</Focused></dd>
          </div>
        )}
      </For>
    </dl>
  ),
  play: async ({ canvas, canvasElement }) => {
    // A real pointer or focus would leave one popover as it opens the next.
    for (const text of canvasElement.querySelectorAll("[data-pinnable], [aria-expanded]")) await fireEvent.pointerEnter(text);
    const text = await canvas.findByTestId("editable-text");
    const range = document.createRange();
    await waitFor(() => expect(text.firstChild).not.toBeNull());
    range.selectNodeContents(text);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
    await waitFor(() => expect(screen.getAllByRole("toolbar")).toHaveLength(5));
    await expect(screen.getAllByRole("tooltip")).toHaveLength(3);
  },
};

export const NextKey: StoryObj = {
  render: () => (
    <div class="p-12">
      <KeyGuideContext value={{ ctrlDown: () => true, ctrlHeld: () => true, atFocus: () => [], atPointer: () => [] }}>
      <Focused>
        <BlockToolbars class="outline-none"
          enabled
          above={() => <RestoreButton steps={[]} operation={noOperation} label="ブロックを元に戻す" />}
        >
          <StyleTextBox as="p">{sentence}</StyleTextBox>
        </BlockToolbars>
      </Focused>
      </KeyGuideContext>
    </div>
  ),
  play: async () => {
    const hint = await screen.findByTestId("next-key-hint");
    await waitFor(() => expect(hint).toBeVisible());
  },
};
