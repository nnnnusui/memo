import { flush } from "solid-js";
import { describe, expect, it } from "vitest";

import { createFocusTree, type FocusScope, type FocusScopeKind } from "./createFocusTree";

type Part = { name: string; parentElement: Part | null };

const part = (name: string, parentElement: Part | null = null): Part => ({ name, parentElement });
const scope = (kind: FocusScopeKind, parent?: FocusScope): FocusScope => ({ kind, parent });

/** A section with a block in it, each with a toolbar at the end of the page, and a menu of the block opened last. */
const setup = () => {
  const tree = createFocusTree<Part>();
  const section = scope("container");
  const block = scope("region", section);
  const group = scope("group", block);
  const [sectionPart, sectionToolbar] = [part("section"), part("section toolbar")];
  const [blockPart, blockToolbar, menu] = [part("block", sectionPart), part("block toolbar"), part("menu")];
  tree.attach(section, sectionPart);
  tree.attach(block, blockPart);
  tree.attach(scope("popover", block), blockToolbar);
  const closeMenu = tree.attach(scope("popover", group), menu);
  tree.attach(scope("popover", section), sectionToolbar);
  const moveTo = (to: Part | null) => {
    tree.moveTo(to);
    flush();
  };
  return { tree, section, block, group, sectionPart, blockPart, menu, blockToolbar, sectionToolbar, closeMenu, moveTo, text: part("text", blockPart) };
};

describe("createFocusTree", () => {
  it("has a region and those around it hold the focus, also from a popover of them", () => {
    const { tree, section, block, sectionPart, menu, sectionToolbar, text, moveTo } = setup();
    const held = () => [tree.holds(block), tree.holds(section)];
    moveTo(text);
    expect(held()).toEqual([true, true]);
    moveTo(part("button", menu));
    expect(held()).toEqual([true, true]);
    moveTo(sectionToolbar);
    expect(held()).toEqual([true, true]);
    moveTo(sectionPart);
    expect(held()).toEqual([false, true]);
    moveTo(part("elsewhere"));
    expect(held()).toEqual([false, false]);
  });

  it("tells where the focus was last while nothing has it", () => {
    const { tree, section, menu, closeMenu, moveTo } = setup();
    moveTo(menu);
    closeMenu();
    moveTo(null);
    expect([tree.within(section), tree.lastWithin(section)]).toEqual([false, true]);
    moveTo(part("elsewhere"));
    expect(tree.lastWithin(section)).toBe(false);
  });

  it("tells a section that has the focus itself, or in its toolbar, from one with the focus in a block of it", () => {
    const { tree, section, sectionPart, sectionToolbar, blockToolbar, text, moveTo } = setup();
    const atSection = [sectionPart, sectionToolbar, text, blockToolbar, null].map((to) => {
      moveTo(to);
      return tree.at(section);
    });
    expect(atSection).toEqual([true, true, false, false, false]);
  });

  it("does not have a region hold the focus of a popover of another", () => {
    const { tree, block, menu, moveTo } = setup();
    const other = scope("region");
    const otherPart = part("other");
    tree.attach(other, otherPart);
    moveTo(otherPart);
    moveTo(menu);
    expect([tree.holds(other), tree.holds(block)]).toEqual([false, true]);
  });

  it("tells the innermost container of where the focus is itself", () => {
    const { tree, section, text, moveTo } = setup();
    const outer = scope("container");
    const inner = scope("container", outer);
    const [innerPart, outerToolbar] = [part("inner"), part("outer toolbar")];
    tree.attach(inner, innerPart);
    tree.attach(scope("popover", outer), outerToolbar);
    moveTo(text);
    expect(tree.container()).toBe(section);
    moveTo(innerPart);
    expect(tree.container()).toBe(inner);
    moveTo(outerToolbar);
    expect(tree.container()).toBe(outer);
  });

  it("has a group hold the focus only while a scope in it does", () => {
    const { tree, group, menu, text, moveTo } = setup();
    moveTo(text);
    expect(tree.within(group)).toBe(false);
    moveTo(menu);
    expect(tree.within(group)).toBe(true);
  });

  it("leads from the innermost popover outwards, the latest first, past those that cannot be entered", () => {
    const { tree, sectionPart, sectionToolbar, blockToolbar, menu, text, moveTo } = setup();
    const next = (canEnter: (popover: Part) => boolean = () => true) => tree.nextPopover(canEnter)?.element.name;
    moveTo(text);
    expect(next()).toBe("menu");
    expect(next((popover) => popover !== menu)).toBe("block toolbar");
    expect(next(() => false)).toBeUndefined();
    for (const [popover, name] of [[menu, "block toolbar"], [blockToolbar, "section toolbar"], [sectionToolbar, undefined]] as const) {
      moveTo(popover);
      expect(next()).toBe(name);
    }
    moveTo(sectionPart);
    expect(next()).toBe("section toolbar");
  });

  it("leads back the same way from a popover, and nowhere from outside them", () => {
    const { tree, sectionPart, sectionToolbar, blockToolbar, menu, text, moveTo } = setup();
    moveTo(text);
    for (const [to, name] of [[text, undefined], [menu, undefined], [blockToolbar, "menu"], [sectionToolbar, "block toolbar"], [sectionPart, undefined]] as const) {
      moveTo(to);
      expect(tree.previousPopover(() => true)?.element.name).toBe(name);
    }
  });

  it("tells what the innermost region with something to open offers, and nothing from a popover", () => {
    const { tree, section, block, menu, text, sectionPart, moveTo } = setup();
    const offering = (name: string | undefined) => ({ guide: () => name, open: () => () => {} });
    const offered = () => tree.offered()?.guide();
    tree.offer(section, offering("section's"));
    const withdraw = tree.offer(block, offering("block's"));
    moveTo(text);
    expect(offered()).toBe("block's");
    moveTo(sectionPart);
    expect(offered()).toBe("section's");
    moveTo(menu);
    expect(offered()).toBeUndefined();
    moveTo(text);
    withdraw();
    tree.offer(block, offering(undefined));
    expect(offered()).toBe("section's");
  });

  it("keeps what had the focus before the popovers as the origin", () => {
    const { tree, menu, blockToolbar, text, moveTo } = setup();
    moveTo(text);
    moveTo(menu);
    moveTo(blockToolbar);
    moveTo(null);
    expect(tree.origin()).toBe(text);
  });

  it("has no popover with the focus once it is closed", () => {
    const { tree, menu, closeMenu, moveTo } = setup();
    moveTo(menu);
    expect(tree.popover()).toBe(menu);
    closeMenu();
    expect(tree.popover()).toBeUndefined();
  });
});
