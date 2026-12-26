import assert from "node:assert/strict";
import test from "node:test";
import { GAME_CONSTANTS } from "../../src/config/constants";
import { MAX_STEP_SEC, PVZ_TICK_HZ, PVZ_TICK_SEC, TIMINGS, secToTicks, ticksToSec } from "../../src/config/timings";

test("PvZ tick conversions (100 Hz)", () => {
  assert.equal(PVZ_TICK_HZ, 100);
  assert.equal(PVZ_TICK_SEC, 0.01);
  assert.ok(Math.abs(ticksToSec(750) - 7.5) < 1e-9);
  assert.equal(secToTicks(4.5), 450);
  assert.equal(secToTicks(0.44), 44);
});

test("timings mirror constants and stage-1 round durations", () => {
  assert.equal(TIMINGS.loop.maxStepSec, MAX_STEP_SEC);
  assert.equal(MAX_STEP_SEC, 0.025);
  assert.equal(TIMINGS.wave.earlyTriggerDamage, GAME_CONSTANTS.WAVE_EARLY_TRIGGER_DAMAGE);
  assert.equal(TIMINGS.wave.minElapsedSec, GAME_CONSTANTS.WAVE_MIN_ELAPSED);
  assert.equal(TIMINGS.wave.maxWaitNormalSec, GAME_CONSTANTS.WAVE_MAX_WAIT_NORMAL);
  assert.equal(TIMINGS.wave.maxWaitFlagSec, GAME_CONSTANTS.WAVE_MAX_WAIT_FLAG);
  assert.equal(TIMINGS.wave.flagBannerSec, GAME_CONSTANTS.FLAG_BANNER_SEC);
  assert.equal(TIMINGS.sun.collectFlightSec, GAME_CONSTANTS.SUN_COLLECT_FLIGHT_SEC);
  assert.equal(TIMINGS.sun.skyBaseSec, GAME_CONSTANTS.SKY_SUN_BASE_SEC);
  assert.equal(TIMINGS.sun.skyStepSec, GAME_CONSTANTS.SKY_SUN_STEP_SEC);
  assert.equal(TIMINGS.sun.skyMaxSec, GAME_CONSTANTS.SKY_SUN_MAX_SEC);

  const r = TIMINGS.round;
  assert.equal(r.introPanRightSec, 0.75);
  assert.equal(r.introPanLeftSec, 0.9);
  assert.ok(Math.abs(r.readySec + r.setSec + r.plantSec - 1.45) < 1e-9);
});
