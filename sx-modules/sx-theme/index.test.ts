import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMaterialYouPalette, hexToHsl } from "./index.ts";

test("expands short hex accents", () => {
  assert.deepEqual(hexToHsl("#f00"), { h: 0, s: 100, l: 50 });
});

test("resolves different surfaces for light and dark system modes", () => {
  const light = buildMaterialYouPalette("#B892FF", false);
  const dark = buildMaterialYouPalette("#B892FF", true);
  assert.equal(light.isLight, true);
  assert.equal(dark.isLight, false);
  assert.notEqual(light.bgPrimary, dark.bgPrimary);
});
