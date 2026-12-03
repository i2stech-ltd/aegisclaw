import test from "node:test";
import assert from "node:assert/strict";
import { checkManifests } from "../scripts/check-manifest.mjs";

test("both manifests satisfy the custody-limited MV3 shape", () => {
  assert.deepEqual(checkManifests(), []);
});
