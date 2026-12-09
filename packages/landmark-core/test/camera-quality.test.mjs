import assert from "node:assert/strict";
import test from "node:test";
import { assessFrameLuminance, evaluateHandSafeZone } from "../dist/index.js";

function holisticFrame(handPoints) {
  const frame = new Array(543).fill(null);
  for (const [index, coords] of handPoints) {
    frame[index] = coords;
  }
  return frame;
}

test("assessFrameLuminance classifies dark, bright, and balanced samples", () => {
  assert.equal(assessFrameLuminance([]).status, "ok");
  assert.equal(assessFrameLuminance([20, 30, 25]).status, "too_dark");
  assert.equal(assessFrameLuminance([230, 240, 245]).status, "too_bright");
  const balanced = assessFrameLuminance([110, 120, 130]);
  assert.equal(balanced.status, "ok");
  assert.equal(balanced.meanLuma, 120);
});

test("evaluateHandSafeZone detects no_hands, out_of_frame, and valid hands", () => {
  assert.equal(evaluateHandSafeZone([]).status, "no_hands");
  assert.equal(evaluateHandSafeZone([holisticFrame([[501, [0, 0, 0]]])]).status, "no_hands");

  const edge = holisticFrame([
    [501, [0.02, 0.5, 0]],
    [502, [0.5, 0.5, 0]],
  ]);
  assert.equal(evaluateHandSafeZone([edge]).status, "out_of_frame");

  const centered = holisticFrame([
    [501, [0.35, 0.45, 0]],
    [522, [0.65, 0.55, 0]],
  ]);
  const res = evaluateHandSafeZone([centered, centered]);
  assert.equal(res.status, "ok");
  assert.equal(res.visibleFrames, 2);
});

