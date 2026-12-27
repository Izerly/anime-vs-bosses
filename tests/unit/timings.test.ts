import assert from "node:assert/strict";
import test from "node:test";
import { GAME_CONSTANTS, START_CD_PVZ_RATIO, START_CD_RATIO } from "../../src/config/constants";
import { LEVELS } from "../../src/config/levels";
import { PLANTS } from "../../src/config/plants";
import {
  MAX_RAW_DT_SEC,
  MAX_STEP_SEC,
  PVZ,
  PVZ_TICK_HZ,
  PVZ_TICK_SEC,
  TIMINGS,
  flagBannerSec,
  secPerCellForVelX,
  secToTicks,
  ticksToSec,
  zombieSpeedPxPerSec,
} from "../../src/config/timings";

test("PvZ tick conversions (100 Hz)", () => {
  assert.equal(PVZ_TICK_HZ, 100);
  assert.equal(PVZ_TICK_SEC, 0.01);
  assert.ok(Math.abs(ticksToSec(750) - 7.5) < 1e-9);
  assert.equal(secToTicks(4.5), 450);
  assert.equal(secToTicks(0.44), 44);
  assert.equal(ticksToSec(PVZ.wave.hugeWaveCountdownTicks), 7.5);
  assert.equal(ticksToSec(PVZ.wave.earlyMinElapsedTicks), 4);
  assert.equal(ticksToSec(PVZ.sun.countdownTicks), 4.25);
  assert.equal(ticksToSec(PVZ.sun.countdownMaxTicks), 9.5);
});

test("timings mirror constants and stage-1 round durations", () => {
  assert.equal(TIMINGS.loop.maxStepSec, MAX_STEP_SEC);
  assert.equal(MAX_STEP_SEC, 0.025);
  assert.equal(TIMINGS.loop.maxRawDtSec, MAX_RAW_DT_SEC);
  assert.equal(MAX_RAW_DT_SEC, 0.05);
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

test("wave timings: spec values as primary, decomp as reference", () => {
  const w = TIMINGS.wave;
  assert.equal(w.earlyTriggerDamage, 0.6);
  assert.equal(w.minElapsedSec, 4.5);
  assert.equal(w.maxWaitNormalSec, 24);
  assert.equal(w.maxWaitFlagSec, 32);
  assert.equal(w.flagBannerSec, 2.2);
  assert.equal(w.tuning, "spec");
  assert.equal(w.pvzTriggerMin, 0.5);
  assert.equal(w.pvzTriggerMax, 0.65);
  assert.equal(w.pvzMinElapsedSec, 4.0);
  assert.equal(w.pvzFlagBannerSec, 7.5);
  assert.equal(w.pvzHugeWaveSec, 7.5);
  assert.equal(w.firstWaveSec, 18);
  assert.equal(w.firstWaveTutorialSec, 14);
  assert.equal(w.wavesPerFlag, 10);
  assert.equal(w.wavesPerFlagTutorial, 8);
  assert.equal(w.pvzFirstWaveSec, 18);
  assert.equal(w.pvzCountdownMinSec, 25);
  assert.equal(w.pvzCountdownBeforeFlagSec, 45);
  assert.equal(flagBannerSec(), 2.2);
  assert.deepEqual(w.budget.baseDifficulty, { yard: 1.0, night: 1.35, pool: 1.75, roof: 2.15 });
});

test("sun economy: start 50, sky curve min(9.5, 4.25 + 0.1*n), sunflower 15 and first 6-7", () => {
  const s = TIMINGS.sun;
  assert.equal(s.startSun, 50);
  for (const lv of LEVELS) assert.equal(lv.sun, 50, `LEVELS[${lv.id}].sun`);
  assert.equal(s.skyBaseSec, 4.25);
  assert.equal(s.skyStepSec, 0.1);
  assert.equal(s.skyMaxSec, 9.5);
  assert.equal(s.skyFirstSec, 4.25);
  assert.equal(s.skyValue, 25);
  assert.equal(s.collectFlightSec, 0.42);
  const curve = (n: number) => Math.min(s.skyMaxSec, s.skyBaseSec + n * s.skyStepSec);
  assert.ok(Math.abs(curve(0) - 4.25) < 1e-9);
  assert.ok(Math.abs(curve(10) - 5.25) < 1e-9);
  assert.equal(curve(1000), 9.5);
  assert.equal(s.pvzCountdownSec, 4.25);
  assert.equal(s.pvzCountdownRangeSec, 2.75);
  assert.equal(s.pvzCountdownMaxSec, 9.5);

  assert.equal(TIMINGS.plants.sunflowerIntervalSec, 15);
  assert.equal(TIMINGS.plants.sunflowerFirstSec, 6);
  assert.equal(TIMINGS.plants.sunflowerFirstMaxSec, 7);
  assert.equal(PLANTS.sunflower.interval, TIMINGS.plants.sunflowerIntervalSec);
  assert.equal(PLANTS.sunflower.sun, TIMINGS.plants.sunflowerSun);
  assert.equal(PVZ.plant.sunflowerLaunchTicks, 2500);
});

test("zombie timings: eat 0.44, arm 67%, dying 0.78, debris 760/0.32, speed 4.7-5.5 s/cell", () => {
  const z = TIMINGS.zombie;
  assert.equal(z.eatCycleSec, 0.44);
  assert.equal(z.armDropHpRatio, 0.67);
  assert.equal(z.dyingSec, 0.78);
  assert.equal(z.dyingStepSec, 0.24);
  assert.equal(z.dyingStepPxPerSec, 14);
  assert.equal(z.debrisGravity, 760);
  assert.equal(z.debrisBounce, 0.32);
  assert.equal(z.walkCycleSec, 1.35);
  assert.equal(z.gargantuarWalkCycleSec, 2.05);
  assert.equal(z.slowFactor, 0.5);
  assert.equal(z.pvzChilledSpeedFactor, 0.4);
  assert.equal(z.slowSec, 8);
  assert.equal(z.freezeSec, 4);
  assert.equal(z.freezeSlowSec, 10);
  assert.equal(z.winterMelonSlowSec, 10);
  assert.equal(z.butterSec, 3.5);

  // Разброс mVelX 0.23-0.37 -> 5.5-4.7 с/клетку.
  assert.equal(secPerCellForVelX(0.23), 5.5);
  assert.equal(secPerCellForVelX(0.37), 4.7);
  assert.ok(Math.abs(secPerCellForVelX(0.3) - 5.1) < 1e-9);
  assert.equal(secPerCellForVelX(0.1), 5.5);
  assert.equal(secPerCellForVelX(0.9), 4.7);

  // Калибровка: двор 114 px, 5.1 с/клетку -> 22.35 px/с; 5.1 с в диапазоне ТЗ 4.7-5.5.
  const spd = zombieSpeedPxPerSec(13, 114, 5.1);
  assert.ok(Math.abs(spd - 114 / 5.1) < 1e-9);
  assert.ok(Math.abs(spd - 22.35) < 0.01);
  const secPerCell = 114 / spd;
  assert.ok(secPerCell >= 4.7 && secPerCell <= 5.5);
  for (const cellW of [110, 114, 117, 128]) {
    const sec = cellW / zombieSpeedPxPerSec(13, cellW, 5.1);
    assert.ok(Math.abs(sec - 5.1) < 1e-9, `cellW ${cellW}`);
  }
  // Относительные скорости видов сохраняются (знаменосец 17/13 быстрее базового).
  assert.ok(zombieSpeedPxPerSec(17, 114, 5.1) > spd);
  assert.equal(PVZ.zombie.velXMin, 0.23);
  assert.equal(PVZ.zombie.velXMax, 0.37);
  assert.equal(PVZ.zombie.chilledSpeedFactor, 0.4);
});

test("plant timings: shooters, catapults, specials, bosses", () => {
  const p = TIMINGS.plants;
  assert.equal(p.shooterIntervalSec, 1.4);
  assert.equal(p.shooterWindupSec, 0.12);
  assert.equal(p.repeaterShotGapSec, 0.14);
  assert.equal(p.gatlingShotGapSec, 0.1);
  assert.equal(p.catapultIntervalSec, 2.9);
  assert.equal(p.catapultWindupSec, 0.24);
  assert.equal(p.catapultWindupMaxSec, 0.26);
  assert.equal(p.catapultThrowSec, 0.07);
  assert.equal(p.catapultSpringSec, 0.21);
  assert.equal(p.catapultSpringMaxSec, 0.22);
  assert.equal(p.potatoMineArmSec, 14);
  assert.equal(p.magnetCdSec, 12);
  assert.equal(p.magnetPullSec, 0.45);
  assert.equal(p.bloverFogSec, 20);
  assert.equal(p.marigoldMinSec, 18);
  assert.equal(p.marigoldMaxSec, 24);
  assert.equal(p.chomperChewSec, 20);
  assert.equal(p.chomperGiantChewSec, 2.5);
  assert.equal(p.chomperGiantDmg, 400);

  assert.equal(TIMINGS.cola.shakeSec, 1.2);
  assert.equal(TIMINGS.cola.dashSec, 0.85);
  assert.equal(TIMINGS.juice.cycleSec, 6.5);
  assert.equal(TIMINGS.juice.healSec, 1.2);
  assert.equal(TIMINGS.juice.healRatio, 0.25);
  assert.equal(TIMINGS.headshake.cycleSec, 3.6);
  assert.equal(TIMINGS.headshake.shakeSec, 0.9);
  assert.equal(TIMINGS.headshake.stunSec, 1);
  assert.equal(TIMINGS.snowmobile.boulderSec, 3.5);
  assert.equal(TIMINGS.gargantuar.impThrowHpRatio, 0.5);

  assert.equal(TIMINGS.defense.garlicHp, 400);
  assert.equal(TIMINGS.defense.potHp, 300);
  assert.equal(TIMINGS.defense.lilyHp, 300);
  assert.equal(TIMINGS.defense.craterSec, 90);
});

test("PLANTS config matches timings table", () => {
  const p = TIMINGS.plants;
  for (const id of ["peashooter", "snow_pea", "repeater", "threepeater", "puff_shroom", "sea_shroom", "cactus", "split_pea", "starfruit"]) {
    assert.equal(PLANTS[id].interval, p.shooterIntervalSec, `interval ${id}`);
  }
  for (const id of ["cabbage_pult", "kernel_pult", "melon_pult", "winter_melon"]) {
    assert.equal(PLANTS[id].interval, p.catapultIntervalSec, `interval ${id}`);
  }
  assert.equal(PLANTS.meme_dog.cd, 7.5);
  assert.equal(PLANTS.meme_dog.chewSec, p.chomperChewSec);
  assert.equal(PLANTS.meme_dog.cost, 150);
  assert.equal(PLANTS.cherry_bomb.cd, 50);
  assert.equal(PLANTS.wall_nut.cd, 30);
  assert.equal(PLANTS.potato_mine.cd, 30);
  assert.equal(PLANTS.marigold.cd, 30);
  assert.equal(PLANTS.marigold.interval, p.marigoldSec);
  assert.equal(PLANTS.sea_shroom.cd, 30);
  assert.equal(PLANTS.plantern.cd, 30);
  assert.equal(PLANTS.garlic.hp, TIMINGS.defense.garlicHp);
  assert.equal(PLANTS.tall_nut.cd, 30);
  assert.equal(PLANTS.pumpkin.cd, 30);
  assert.equal(PLANTS.ice_shroom.freeze, TIMINGS.zombie.freezeSec);
  // Кулдауны категорий из gPlantDefs: 750 / 3000 / 5000 мс.
  for (const [id, def] of Object.entries(PLANTS)) {
    assert.ok([7.5, 30, 50].includes(def.cd), `unexpected cd ${id}=${def.cd}`);
  }
});

test("progression: startCd = 0.65 * cd, slots 6->9, tutorial rows", () => {
  const prog = TIMINGS.progression;
  assert.equal(prog.startSun, 50);
  assert.equal(prog.startCdRatio, 0.65);
  assert.equal(START_CD_PVZ_RATIO, 0.65);
  assert.equal(prog.slotBase, 6);
  assert.equal(prog.slotMax, 9);
  assert.deepEqual([...prog.rowsTutorialLevel1], [2]);
  assert.deepEqual([...prog.rowsTutorialLevels23], [1, 2, 3]);

  const heavy = [
    "cherry_bomb", "doom_shroom", "jalapeno", "ice_shroom", "potato_mine", "squash", "wall_nut",
    "tall_nut", "pumpkin", "gatling_pea", "twin_sunflower", "gloom_shroom", "cattail", "winter_melon",
  ];
  for (const id of heavy) {
    assert.equal(START_CD_RATIO[id], 0.65, `startCd ${id}`);
    assert.ok(PLANTS[id], `known plant ${id}`);
    const startCd = Math.round(PLANTS[id].cd * START_CD_RATIO[id] * 10) / 10;
    assert.ok(startCd > 0 && startCd < PLANTS[id].cd, `startCd range ${id}`);
  }
  for (const id of ["sunflower", "sun_shroom", "peashooter", "puff_shroom", "lily_pad", "flower_pot", "cabbage_pult"]) {
    assert.equal(START_CD_RATIO[id], undefined, `${id} has no startCd`);
  }
  // Cherry 50 * 0.65 = 32.5 (ТЗ §14.1: «старт-КД 32 с»), ice/doom 50 * 0.65 = 32.5 (ТЗ: 35 с).
  assert.equal(Math.round(PLANTS.cherry_bomb.cd * START_CD_RATIO.cherry_bomb * 10) / 10, 32.5);
});

test("PVZ reference constants match decompilation values", () => {
  assert.equal(PVZ.wave.countdownFirstWaveTicks, 1800);
  assert.equal(PVZ.wave.countdownTicks, 2500);
  assert.equal(PVZ.wave.countdownRangeTicks, 600);
  assert.equal(PVZ.wave.countdownBeforeFlagTicks, 4500);
  assert.equal(PVZ.wave.earlyMinElapsedTicks, 400);
  assert.equal(PVZ.wave.countdownMinTicks, 200);
  assert.equal(PVZ.wave.triggerHealthMin, 0.5);
  assert.equal(PVZ.wave.triggerHealthMax, 0.65);
  assert.equal(PVZ.wave.hugeWaveCountdownTicks, 750);
  assert.equal(PVZ.wave.hugeWaveSirenAtTicks, 725);
  assert.equal(PVZ.sun.countdownTicks, 425);
  assert.equal(PVZ.sun.countdownRangeTicks, 275);
  assert.equal(PVZ.sun.countdownMaxTicks, 950);
  assert.equal(PVZ.zombie.armDropAtHp, 2 / 3);
  assert.equal(PVZ.plant.rechargeFastMs, 750);
  assert.equal(PVZ.plant.rechargeSlowMs, 3000);
  assert.equal(PVZ.plant.rechargeVerySlowMs, 5000);
  assert.equal(PVZ.plant.productionFlashTicks, 100);
  assert.equal(PVZ.plant.catapultLaunchTicks, 300);
});
