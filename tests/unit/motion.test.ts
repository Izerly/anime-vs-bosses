import assert from "node:assert/strict";
import test from "node:test";
import {
  clamp01,
  dampedSpring,
  easeInOutCubic,
  easeInOutSine,
  easeOutCubic,
  easeOutQuad,
  lerp,
  sampleKeyframes,
  type BoneKeyframe,
} from "../../src/game/motion";

test("easings: endpoints, clamping, midpoint", () => {
  for (const fn of [easeOutQuad, easeOutCubic, easeInOutCubic, easeInOutSine]) {
    assert.equal(fn(0), 0);
    assert.equal(fn(1), 1);
    assert.equal(fn(-1), 0);
    assert.equal(fn(2), 1);
  }
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.ok(Math.abs(easeInOutSine(0.5) - 0.5) < 1e-12);
  assert.ok(easeInOutSine(0.25) < 0.25 && easeInOutSine(0.75) > 0.75);
  assert.ok(Math.abs(easeOutQuad(0.5) - 0.75) < 1e-12);
  assert.ok(Math.abs(easeOutCubic(0.5) - 0.875) < 1e-12);
  assert.equal(clamp01(-0.5), 0);
  assert.equal(clamp01(1.5), 1);
  assert.equal(lerp(10, 20, 0.25), 12.5);
});

test("dampedSpring: 1 at k=0, 0 at k>=1, matches formula inside", () => {
  assert.ok(Math.abs(dampedSpring(0) - 1) < 1e-12);
  assert.equal(dampedSpring(1), 0);
  assert.equal(dampedSpring(1.5), 0);
  const expected = Math.exp(-2.1) * Math.cos(Math.PI * 0.75);
  assert.ok(Math.abs(dampedSpring(0.5) - expected) < 1e-12);
});

test("sampleKeyframes: linear interpolation inside a segment", () => {
  const keys: BoneKeyframe[] = [
    { t: 0, x: 0, y: 0, rot: 0, sx: 1, sy: 1 },
    { t: 0.5, x: 10, y: -4, rot: 0.2, sx: 1.1, sy: 0.9 },
    { t: 1, x: 0, y: 0, rot: 0, sx: 1, sy: 1 },
  ];
  const mid = sampleKeyframes(keys, 0.25);
  assert.equal(mid.x, 5);
  assert.equal(mid.y, -2);
  assert.ok(Math.abs(mid.rot - 0.1) < 1e-12);
  assert.ok(Math.abs(mid.sx - 1.05) < 1e-12);
  assert.ok(Math.abs(mid.sy - 0.95) < 1e-12);

  const wrappedTime = sampleKeyframes(keys, 1.25);
  assert.ok(Math.abs(wrappedTime.x - 5) < 1e-9);

  const empty = sampleKeyframes([], 0.3);
  assert.deepEqual(empty, { t: 0, x: 0, y: 0, rot: 0, sx: 1, sy: 1 });
});

test("sampleKeyframes: cyclic wrap between last and first key without t=1", () => {
  const keys: BoneKeyframe[] = [
    { t: 0.1, x: 4, y: 0, rot: 0, sx: 1, sy: 1 },
    { t: 0.6, x: 14, y: 0, rot: 0, sx: 1, sy: 1 },
  ];
  const wrapped = sampleKeyframes(keys, 0.85);
  assert.ok(Math.abs(wrapped.x - 9) < 1e-9);
  assert.ok(Math.abs(wrapped.t - 0.85) < 1e-12);

  const beforeFirst = sampleKeyframes(keys, 0.05);
  // 0.05 + 1 = 1.05 → (1.05 - 0.6) / 0.5 = 0.9 → 14 + (4 - 14) * 0.9 = 5
  assert.ok(Math.abs(beforeFirst.x - 5) < 1e-9);
});

test("sampleKeyframes: non-cyclic clamps to first/last key", () => {
  const keys: BoneKeyframe[] = [
    { t: 0.2, x: 2, y: 0, rot: 0, sx: 1, sy: 1 },
    { t: 0.4, x: 8, y: 0, rot: 0, sx: 1, sy: 1 },
  ];
  assert.equal(sampleKeyframes(keys, 0.1, false).x, 2);
  assert.ok(Math.abs(sampleKeyframes(keys, 0.3, false).x - 5) < 1e-9);
  assert.equal(sampleKeyframes(keys, 0.9, false).x, 8);
});
