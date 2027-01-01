import { describe, expect, it } from "vitest";

import { drawn, matches } from "./triggers";

const event = (key: string, held: Partial<Record<"ctrlKey" | "shiftKey" | "altKey" | "metaKey", boolean>> = {}) =>
  ({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...held }) as KeyboardEvent;

describe("matches", () => {
  it("tells Tab from Shift+Tab, and either from one with another key held", () => {
    expect(matches("Tab", event("Tab"))).toBe(true);
    expect(matches("Tab", event("Tab", { shiftKey: true }))).toBe(false);
    expect(matches("Shift+Tab", event("Tab", { shiftKey: true }))).toBe(true);
    expect(matches("Tab", event("Tab", { ctrlKey: true }))).toBe(false);
  });

  it("takes Ctrl+. also from a layout that needs Shift for it", () => {
    expect(matches("Ctrl+.", event(".", { ctrlKey: true }))).toBe(true);
    expect(matches("Ctrl+.", event(".", { ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(matches("Ctrl+.", event("."))).toBe(false);
  });

  it("tells Ctrl+Enter from Enter, and from one with Shift held too", () => {
    expect(matches("Ctrl+Enter", event("Enter", { ctrlKey: true }))).toBe(true);
    expect(matches("Ctrl+Enter", event("Enter"))).toBe(false);
    expect(matches("Ctrl+Enter", event("Enter", { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(matches("Enter", event("Enter", { ctrlKey: true }))).toBe(false);
  });

  it("takes any of the keys that do the same", () => {
    expect(["Enter", " "].map((key) => matches("Enter/Space", event(key)))).toEqual([true, true]);
    expect(["ArrowLeft", "ArrowUp"].map((key) => matches("←→", event(key)))).toEqual([true, false]);
  });

  it("takes the arrow keys also while Ctrl is still held", () => {
    expect(matches("↑↓", event("ArrowDown", { ctrlKey: true }))).toBe(true);
    expect(matches("←→", event("ArrowRight", { ctrlKey: true }))).toBe(true);
  });

  it("takes Cmd in place of Ctrl for undoing on a Mac, and Ctrl+Y as Ctrl+Shift+Z", () => {
    const undoing = [event("z", { ctrlKey: true }), event("z", { metaKey: true })];
    expect(undoing.map((each) => matches("Ctrl+Z", each, false))).toEqual([true, false]);
    expect(undoing.map((each) => matches("Ctrl+Z", each, true))).toEqual([false, true]);
    const redoing = [event("Z", { ctrlKey: true, shiftKey: true }), event("y", { ctrlKey: true }), event("z", { ctrlKey: true })];
    expect(redoing.map((each) => matches("Ctrl+Shift+Z", each, false))).toEqual([true, true, false]);
    expect([drawn("Ctrl+Shift+Z", true), drawn("Ctrl+Shift+Z", false), drawn("Ctrl+Enter", true)]).toEqual(["⌘+Shift+Z", "Ctrl+Shift+Z", "Ctrl+Enter"]);
  });

  it("takes no key for what only the browser acts on", () => {
    expect(matches("Shift+←→", event("ArrowLeft", { shiftKey: true }))).toBe(false);
  });
});
