import test from "node:test";
import assert from "node:assert/strict";
import { unavailable } from "./index.ts";
test("unconfigured sources never report a successful check", () => {
  assert.deepEqual(unavailable("Source not connected"), { state: "unavailable", reason: "Source not connected" });
});
