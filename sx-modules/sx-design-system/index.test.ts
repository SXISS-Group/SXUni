import test from "node:test";
import assert from "node:assert/strict";
import { Motion, Theme, UI } from "./index.ts";
test("umbrella package exposes all three public interfaces", () => {
  assert.equal(typeof UI.Dialog, "function");
  assert.equal(typeof Theme.applyThemeTokens, "function");
  assert.equal(typeof Motion.MotionProvider, "function");
});
