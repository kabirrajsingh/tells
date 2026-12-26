import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isTypingTarget, resolveGlobalShortcut } from "../lib/shortcuts.ts";

describe("isTypingTarget", () => {
  it("returns true for form controls and contentEditable targets", () => {
    assert.equal(isTypingTarget({ tagName: "INPUT" }), true);
    assert.equal(isTypingTarget({ tagName: "input" }), true);
    assert.equal(isTypingTarget({ tagName: "TEXTAREA" }), true);
    assert.equal(isTypingTarget({ tagName: "SELECT" }), true);
    assert.equal(isTypingTarget({ tagName: "DIV", isContentEditable: true }), true);
    assert.equal(isTypingTarget({ isContentEditable: true }), true);
  });

  it("returns false for non-typing elements, null, and undefined", () => {
    assert.equal(isTypingTarget({ tagName: "BUTTON" }), false);
    assert.equal(isTypingTarget({ tagName: "DIV" }), false);
    assert.equal(isTypingTarget({ tagName: "DIV", isContentEditable: false }), false);
    assert.equal(isTypingTarget({}), false);
    assert.equal(isTypingTarget(null), false);
    assert.equal(isTypingTarget(undefined), false);
  });
});

describe("resolveGlobalShortcut", () => {
  it("maps keys 1-5 to the five workspace tabs", () => {
    assert.deepEqual(resolveGlobalShortcut({ key: "1" }, false), { kind: "tab", tab: "utility" });
    assert.deepEqual(resolveGlobalShortcut({ key: "2" }, false), { kind: "tab", tab: "operator" });
    assert.deepEqual(resolveGlobalShortcut({ key: "3" }, false), { kind: "tab", tab: "tells" });
    assert.deepEqual(resolveGlobalShortcut({ key: "4" }, false), { kind: "tab", tab: "predict" });
    assert.deepEqual(resolveGlobalShortcut({ key: "5" }, false), { kind: "tab", tab: "prep" });
  });

  it("maps ? to help and d/D to toggleDemo", () => {
    assert.deepEqual(resolveGlobalShortcut({ key: "?" }, false), { kind: "help" });
    assert.deepEqual(resolveGlobalShortcut({ key: "d" }, false), { kind: "toggleDemo" });
    assert.deepEqual(resolveGlobalShortcut({ key: "D" }, false), { kind: "toggleDemo" });
  });

  it("returns null for unknown keys", () => {
    for (const key of ["0", "6", "a", "Escape", "ArrowLeft", "ArrowRight", " ", "toString"]) {
      assert.equal(resolveGlobalShortcut({ key }, false), null);
    }
  });

  it("ignores events with ctrl, meta, or alt modifiers", () => {
    for (const key of ["1", "5", "?", "d", "D"]) {
      assert.equal(resolveGlobalShortcut({ key, ctrlKey: true }, false), null);
      assert.equal(resolveGlobalShortcut({ key, metaKey: true }, false), null);
      assert.equal(resolveGlobalShortcut({ key, altKey: true }, false), null);
    }
    assert.equal(resolveGlobalShortcut({ key: "?", ctrlKey: true }, true), null);
    assert.equal(resolveGlobalShortcut({ key: "?", metaKey: true }, true), null);
    assert.equal(resolveGlobalShortcut({ key: "?", altKey: true }, true), null);
  });

  it("ignores events originating from typing targets", () => {
    const targets = [
      { tagName: "INPUT" },
      { tagName: "input" },
      { tagName: "TEXTAREA" },
      { tagName: "SELECT" },
      { tagName: "DIV", isContentEditable: true },
    ];
    for (const target of targets) {
      assert.equal(resolveGlobalShortcut({ key: "1", target }, false), null);
      assert.equal(resolveGlobalShortcut({ key: "d", target }, false), null);
      assert.equal(resolveGlobalShortcut({ key: "?", target }, false), null);
      assert.equal(resolveGlobalShortcut({ key: "?", target }, true), null);
    }
  });

  it("blocks tab and demo shortcuts when a modal is open while still allowing ?", () => {
    for (const key of ["1", "2", "3", "4", "5", "d", "D", "Escape", "ArrowLeft", " "]) {
      assert.equal(resolveGlobalShortcut({ key }, true), null);
    }
    assert.deepEqual(resolveGlobalShortcut({ key: "?" }, true), { kind: "help" });
  });
});
