import { describe, expect, it } from "vitest";

import { matches } from "./triggers";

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

  it("takes the up and down keys also while Ctrl is still held from Ctrl+.", () => {
    expect(matches("↑↓", event("ArrowDown", { ctrlKey: true }))).toBe(true);
    expect(matches("←→", event("ArrowRight", { ctrlKey: true }))).toBe(false);
  });

  it("takes no key for what only the browser acts on", () => {
    expect(matches("Shift+←→", event("ArrowLeft", { shiftKey: true }))).toBe(false);
  });
});
