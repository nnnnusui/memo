import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

import { textBoxClass } from "./editable/TextRuns";
import { discardIcon, resendIcon, restoreIcon } from "./icon/names";
import { IconButton } from "./IconButton";
import { contentToolbarButtonClass, contentToolbarClass } from "./toolbarClass";

export default {} satisfies Meta;

type Candidate = { name: string; rows: readonly (readonly [string, () => JSX.Element])[] };

const Candidates = (p: { candidates: readonly Candidate[] }) => (
  <div class="flex flex-col gap-8">
    <For each={p.candidates}>
      {({ name, rows }) => (
        <section>
          <h2 class="mb-2 text-sm text-link">{name}</h2>
          <dl class="grid items-center grid-cols-[10rem_1fr] gap-x-4">
            <For each={rows}>
              {([label, view]) => (
                <>
                  <dt class="text-sm text-dim">{label}</dt>
                  <dd class={textBoxClass}>{view()}</dd>
                </>
              )}
            </For>
          </dl>
        </section>
      )}
    </For>
  </div>
);

type Look = { toolbar: string; restore: string; resend: string; discard: string };

const pageButtonClass = "p-1.5 hover:bg-main/15 text-base/none";

const page: Look = {
  toolbar: "bg-base shadow-xl border border-main/30 rounded-lg overflow-hidden flex items-center",
  restore: pageButtonClass,
  resend: `${pageButtonClass} text-accent`,
  discard: `${pageButtonClass} text-dim`,
};

const inverted: Look = {
  toolbar: contentToolbarClass,
  restore: contentToolbarButtonClass,
  resend: `${contentToolbarButtonClass} text-accent`,
  discard: contentToolbarButtonClass,
};

const Restore = (p: { look: Look }) => (
  <div class="flex">
    <div class={p.look.toolbar}>
      <IconButton class={p.look.restore}
        icon={restoreIcon}
        label="テキストを元に戻す"
        onApply={() => {}}
      />
    </div>
  </div>
);

const Rejection = (p: { look: Look }) => (
  <div class="flex">
    <div class={p.look.toolbar}>
      <IconButton class={p.look.resend}
        icon={resendIcon}
        label="再送"
        onApply={() => {}}
      />
      <IconButton class={p.look.discard}
        icon={discardIcon}
        label="取り消し"
        onApply={() => {}}
      />
    </div>
  </div>
);

const popoversOf = (name: string, restore: Look, rejection: Look): Candidate => ({
  name,
  rows: [
    ["差分から元に戻す", () => <Restore look={restore} />],
    ["却下された編集", () => <Rejection look={rejection} />],
  ],
});

export const Popovers: StoryObj = {
  render: () => (
    <Candidates
      candidates={[
        popoversOf("A. 現状", inverted, page),
        popoversOf("B. 元に戻す操作を、却下の操作に揃える", page, page),
        popoversOf("C. 却下の操作を、元に戻す操作に揃える", inverted, inverted),
      ]}
    />
  ),
};

const Sentence = (p: { children: JSX.Element }) => (
  <>
    朝は晴れていて、
    {p.children}
    夜には星が見えた。
  </>
);
const part = "昼から雨が降り、";
const pending = () => <Sentence><s class="text-dim">{part}</s></Sentence>;
const diff = () => <Sentence><del class="bg-accent/25 rounded-sm no-underline">{part}</del></Sentence>;

export const Removals: StoryObj = {
  render: () => (
    <Candidates
      candidates={[
        {
          name: "1. 現状",
          rows: [
            ["送信中の削除", pending],
            ["却下された削除", () => <Sentence><s class="text-dim decoration-accent">{part}</s></Sentence>],
            ["差分の削除", diff],
          ],
        },
        {
          name: "2. 却下された削除に、却下された注釈と同じ赤い波線を足す",
          rows: [
            ["送信中の削除", pending],
            ["却下された削除", () => <Sentence><span class="underline decoration-wavy decoration-accent underline-offset-4"><s class="text-dim">{part}</s></span></Sentence>],
            ["差分の削除", diff],
          ],
        },
        {
          name: "3. 2 に加えて、差分の削除にも取り消し線を引く",
          rows: [
            ["送信中の削除", pending],
            ["却下された削除", () => <Sentence><span class="underline decoration-wavy decoration-accent underline-offset-4"><s class="text-dim">{part}</s></span></Sentence>],
            ["差分の削除", () => <Sentence><del class="bg-accent/25 rounded-sm decoration-accent">{part}</del></Sentence>],
          ],
        },
      ]}
    />
  ),
};
