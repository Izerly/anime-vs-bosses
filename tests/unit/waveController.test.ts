import assert from "node:assert/strict";
import test from "node:test";
import { GAME_CONSTANTS } from "../../src/config/constants";
import { LEVELS, buildSurvival, getEnabledRows, getMaxSeedSlots } from "../../src/config/levels";
import { ZOMBIES } from "../../src/config/zombies";
import { createTracker, remainingWaveHp, shouldTriggerNextWave, type ActiveWaveTracker } from "../../src/game/WaveController";

function zombie(uid: number, hp: number, extra: Partial<{ armor: number; hypno: boolean; state: string }> = {}) {
  return { uid, hp, armor: extra.armor ?? 0, hypno: extra.hypno ?? false, state: extra.state ?? "walk" };
}

function armedTracker(initialTotalHp: number, uids: number[]): ActiveWaveTracker {
  const t = createTracker(0);
  t.trackedUids = new Set(uids);
  t.initialTotalHp = initialTotalHp;
  return t;
}

test("shouldTriggerNextWave: 60% damage triggers only after WAVE_MIN_ELAPSED", () => {
  const tracker = armedTracker(200, [1, 2]);
  // остаток 80 из 200 → снесено 60%
  const zombies = [zombie(1, 30), zombie(2, 50)];
  tracker.elapsed = GAME_CONSTANTS.WAVE_MIN_ELAPSED - 0.1;
  assert.deepEqual(shouldTriggerNextWave(tracker, zombies, false), { trigger: false, reason: "none" });
  tracker.elapsed = GAME_CONSTANTS.WAVE_MIN_ELAPSED;
  assert.deepEqual(shouldTriggerNextWave(tracker, zombies, false), { trigger: true, reason: "damage" });
});

test("shouldTriggerNextWave: 59% damage does not trigger by damage, but times out", () => {
  const tracker = armedTracker(200, [1, 2]);
  const zombies = [zombie(1, 31), zombie(2, 50)]; // остаток 81 → 59.5%
  tracker.elapsed = 10;
  assert.deepEqual(shouldTriggerNextWave(tracker, zombies, false), { trigger: false, reason: "none" });
  tracker.elapsed = GAME_CONSTANTS.WAVE_MAX_WAIT_NORMAL - 0.01;
  assert.equal(shouldTriggerNextWave(tracker, zombies, false).trigger, false);
  tracker.elapsed = GAME_CONSTANTS.WAVE_MAX_WAIT_NORMAL;
  assert.deepEqual(shouldTriggerNextWave(tracker, zombies, false), { trigger: true, reason: "timeout" });
});

test("shouldTriggerNextWave: flag wave uses longer max wait", () => {
  const tracker = armedTracker(200, [1]);
  const zombies = [zombie(1, 200)];
  tracker.elapsed = GAME_CONSTANTS.WAVE_MAX_WAIT_NORMAL + 1;
  assert.equal(shouldTriggerNextWave(tracker, zombies, true).trigger, false);
  tracker.elapsed = GAME_CONSTANTS.WAVE_MAX_WAIT_FLAG;
  assert.deepEqual(shouldTriggerNextWave(tracker, zombies, true), { trigger: true, reason: "timeout" });
});

test("shouldTriggerNextWave: triggeredNext blocks repeated triggers", () => {
  const tracker = armedTracker(200, [1]);
  tracker.elapsed = 999;
  tracker.triggeredNext = true;
  assert.deepEqual(shouldTriggerNextWave(tracker, [zombie(1, 0)], false), { trigger: false, reason: "none" });
});

test("remainingWaveHp ignores hypno, dying, mowed, ash and untracked zombies", () => {
  const tracker = armedTracker(1000, [1, 2, 3]);
  const zombies = [
    zombie(1, 100, { armor: 50 }),
    zombie(2, 200, { hypno: true }),
    zombie(3, 300, { state: "dying" }),
    zombie(4, 400, { state: "walk" }),
    zombie(5, 500, { state: "mowed" }),
    zombie(6, 600, { state: "ash" }),
    zombie(7, 700, { state: "walk" }),
  ];
  assert.equal(remainingWaveHp(tracker, zombies), 150);
});

test("campaign levels: flags, wave counts, first wave, budget rows, bosses", () => {
  assert.equal(LEVELS.length, 40);
  for (const lv of LEVELS) {
    const stageIdx = (lv.id - 1) % 10;
    const expectedFlags = stageIdx <= 3 ? 1 : stageIdx <= 7 ? 2 : 3;
    const wavesPerFlag = stageIdx === 0 ? 8 : 10;
    assert.equal(lv.flagCount, expectedFlags, `flagCount L${lv.id}`);
    assert.equal(lv.waves.length, expectedFlags * wavesPerFlag, `wave count L${lv.id}`);
    assert.equal(lv.sun, 50, `start sun L${lv.id}`);

    const first = lv.waves[0];
    assert.equal(first.groups.length, 1, `first wave single group L${lv.id}`);
    assert.equal(first.groups[0].z, "boss_basic", `first wave basic L${lv.id}`);
    assert.equal(first.groups[0].n, 1);
    assert.equal(first.flag, false);
    assert.equal(first.t, stageIdx === 0 ? 14 : 16);

    assert.equal(lv.waves[lv.waves.length - 1].flag, true, `last wave flag L${lv.id}`);

    for (let w = 0; w < lv.waves.length; w++) {
      const wave = lv.waves[w];
      assert.equal(wave.flag, (w + 1) % wavesPerFlag === 0, `flag position L${lv.id} w${w}`);
      assert.ok(wave.groups.length > 0, `non-empty wave L${lv.id} w${w}`);
      for (const grp of wave.groups) {
        assert.ok(ZOMBIES[grp.z], `unknown zombie ${grp.z} L${lv.id}`);
        assert.ok(grp.n >= 1);
        assert.notEqual(grp.z, "boss_mini_imp", "mini imp only comes from gargantuar throw");
        if (grp.row !== undefined) {
          assert.ok(grp.row >= 0 && grp.row < (lv.loc === "pool" ? 6 : 5), `row in range L${lv.id}`);
          assert.ok(lv.enabledRows.includes(grp.row), `row enabled L${lv.id} w${w} row ${grp.row}`);
        }
      }
    }
  }

  // Ночь/Бассейн/Крыша: все ряды открыты; туториал только в начале Двора.
  assert.deepEqual(getEnabledRows(1, "yard"), [2]);
  assert.deepEqual(getEnabledRows(2, "yard"), [1, 2, 3]);
  assert.deepEqual(getEnabledRows(3, "yard"), [1, 2, 3]);
  assert.deepEqual(getEnabledRows(4, "yard"), [0, 1, 2, 3, 4]);
  assert.deepEqual(getEnabledRows(11, "night"), [0, 1, 2, 3, 4]);
  assert.deepEqual(getEnabledRows(21, "pool"), [0, 1, 2, 3, 4, 5]);
  assert.equal(LEVELS[0].enabledRows.length, 1);
});

test("slots progression 6 -> 7 -> 8 -> 9 and observation mode", () => {
  assert.equal(getMaxSeedSlots(1, false, 0), 6);
  assert.equal(getMaxSeedSlots(10, false, 0), 6);
  assert.equal(getMaxSeedSlots(11, false, 0), 7);
  assert.equal(getMaxSeedSlots(20, false, 0), 7);
  assert.equal(getMaxSeedSlots(21, false, 0), 8);
  assert.equal(getMaxSeedSlots(30, false, 0), 8);
  assert.equal(getMaxSeedSlots(31, false, 0), 9);
  assert.equal(getMaxSeedSlots(40, false, 0), 9);
  assert.equal(getMaxSeedSlots(1, true, 0), 9);
  assert.equal(getMaxSeedSlots(41, false, 0), 9);
  assert.equal(getMaxSeedSlots(5, false, 3), 9);
});

test("final bosses of locations 30 and 40; conveyor finales", () => {
  const last30 = LEVELS[29].waves.at(-1)!;
  assert.ok(last30.groups.some((g) => g.z === "boss_mega_gargantuar"));
  assert.equal(LEVELS[29].flagCount, 3);

  const last40 = LEVELS[39].waves.at(-1)!;
  assert.ok(last40.groups.some((g) => g.z === "boss_super_snowmobile"));
  assert.equal(LEVELS[39].flagCount, 3);
  assert.equal(LEVELS[39].conveyor, true);

  // Конвейеры на 10/20/30/40
  for (const id of [10, 20, 30, 40]) {
    assert.equal(LEVELS[id - 1].conveyor, true, `conveyor L${id}`);
    assert.equal(LEVELS[id - 1].minigame, "conveyor");
  }
  assert.equal(LEVELS[4].minigame, "bowling");
  assert.equal(LEVELS[14].minigame, "whack");
  assert.equal(LEVELS[34].minigame, "artillery");
});

test("survival: 80 waves, flag every 5th, full field, 9 slots", () => {
  const sv = buildSurvival("pool");
  assert.equal(sv.waves.length, 80);
  assert.equal(sv.flagCount, 16);
  assert.equal(sv.maxSlots, 9);
  assert.deepEqual(sv.enabledRows, [0, 1, 2, 3, 4, 5]);
  assert.equal(sv.sun, 250);
  assert.equal(sv.waves[4].flag, true);
  assert.equal(sv.waves[9].groups.some((g) => g.z === "boss_mega_gargantuar"), true);
});
