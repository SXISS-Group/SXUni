import assert from "node:assert/strict";
import { test } from "node:test";
import { civilDayDifference, localDateKey } from "./index.ts";

test("formats a local calendar date", () => {
  assert.equal(localDateKey(new Date(2026, 0, 3, 23, 45)), "2026-01-03");
});

test("counts civil days across months and leap days", () => {
  assert.equal(civilDayDifference(new Date(2024, 2, 1, 0), new Date(2024, 1, 28, 23)), 2);
  assert.equal(civilDayDifference(new Date(2024, 1, 28), new Date(2024, 2, 1)), -2);
});
