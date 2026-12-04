import test from "node:test";
import assert from "node:assert/strict";
import { staggerIndex, motionTokens } from "./index.ts";
test("stagger caps long lists and clamps negative indices", () => {
  assert.equal(staggerIndex(-3), 0);
  assert.equal(staggerIndex(1), 1);
  assert.equal(staggerIndex(200), motionTokens.maxStaggerItems - 1);
});
