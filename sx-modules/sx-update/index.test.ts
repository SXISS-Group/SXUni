import test from "node:test";
import assert from "node:assert/strict";
import { unavailable } from "./index.ts";
test("unconfigured sources never report a successful check", () => {
  assert.deepEqual(unavailable("Source not connected"), { state: "unavailable", reason: "Source not connected" });
});
import { compareStableVersions } from "./index.ts";
import { test as versionTest } from "node:test";
import { strict as versionAssert } from "node:assert";

versionTest("stable comparison rejects previews, malformed versions and downgrades", () => {
  versionAssert.equal(compareStableVersions("v4.10.0", "4.9.9"), 1);
  versionAssert.equal(compareStableVersions("4.0.0+build.2", "4.0.0"), 0);
  versionAssert.equal(compareStableVersions("3.9.9", "4.0.0"), -1);
  versionAssert.equal(compareStableVersions("4.0.1-rc.1", "4.0.0"), undefined);
  versionAssert.equal(compareStableVersions("04.0.1", "4.0.0"), undefined);
});
