import { onSettled } from "solid-js";
import { expect, fireEvent } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

import { bindKeys } from ".";
import { askGuides, type KeyBinding } from "./bindKeys";

export default { tags: ["!autodocs"] } satisfies Meta;

const ran: string[] = [];

const binding = (name: string, rest: Partial<KeyBinding> = {}): KeyBinding => ({ trigger: "Esc", guide: () => name, ...rest });

const acting = (name: string, rest: Partial<KeyBinding> = {}): KeyBinding => binding(name, { run: () => ran.push(name), ...rest });

/** Each is bound to an element in that of the one before. */
const Nested = (p: { bindings: readonly KeyBinding[]; capture?: boolean }) => {
  let outer: HTMLElement | undefined;
  onSettled(() => {
    let element: Element | null | undefined = outer;
    const releases = p.bindings.map((each, index) => {
      const release = element ? bindKeys(element, [each], { capture: index === 0 && p.capture === true }) : () => {};
      element = element?.firstElementChild;
      return release;
    });
    return () => releases.forEach((release) => release());
  });
  return <div ref={(element) => (outer = element)}><div><button type="button">押す</button></div></div>;
};

const cases = [
  { name: "one that acts hides those around it", bindings: [acting("outer"), acting("inner")], told: ["inner"], runs: ["inner"] },
  { name: "one that only tells hides none", bindings: [acting("outer"), binding("inner")], told: ["inner", "outer"], runs: ["outer"] },
  {
    name: "one that does nothing now is passed",
    bindings: [acting("outer"), acting("inner", { guide: () => undefined })], told: ["outer"], runs: ["outer"],
  },
  {
    name: "one that does nothing now but blocks hides those around it",
    bindings: [acting("outer"), acting("inner", { guide: () => undefined, blocks: () => true })], told: [], runs: [],
  },
  { name: "one that captures comes first", bindings: [acting("outer"), acting("inner")], capture: true, told: ["outer"], runs: ["outer"] },
];

/** What is told is what the key then does. */
export const Reached: StoryObj = {
  render: () => <>{cases.map(({ bindings, capture = false }) => <Nested bindings={bindings} capture={capture} />)}</>,
  play: async ({ canvas }) => {
    const buttons = canvas.getAllByRole("button");
    for (const [index, { name, told, runs }] of cases.entries()) {
      const button = buttons[index]!;
      ran.length = 0;
      await expect(askGuides(button, "Esc").map(({ text }) => text), name).toEqual(told);
      await expect(ran, name).toEqual([]);
      await fireEvent.keyDown(button, { key: "Escape" });
      await expect(ran, name).toEqual(runs);
    }
  },
};
