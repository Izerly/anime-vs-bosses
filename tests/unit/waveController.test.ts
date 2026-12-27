import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { GAME_CONSTANTS, START_CD_PVZ_RATIO, START_CD_RATIO, type WaveTuningSource } from "../../src/config/constants";
import { LEVELS, buildSurvival, getEnabledRows, getMaxSeedSlots, type LevelDef, type WaveDef } from "../../src/config/levels";
import { PLANTS } from "../../src/config/plants";
import { TIMINGS } from "../../src/config/timings";
import { ZOMBIES } from "../../src/config/zombies";
import { checkPlacement, type CellState } from "../../src/game/grid";
import {
  createTracker,
  remainingWaveHp,
  rollTriggerThreshold,
  shouldTriggerNextWave,
  waveTuning,
  type ActiveWaveTracker,
} from "../../src/game/WaveController";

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
    assert.equal(first.t, stageIdx === 0 ? 14 : 18);

    // Бюджет: каждая волна непустая и набрана по весу угроз (ТЗ §9.2-9.3).
    for (const wave of lv.waves) {
      const weight = wave.groups.reduce((s, grp) => s + ZOMBIES[grp.z].weight * grp.n, 0);
      assert.ok(weight >= 1, `non-empty threat budget L${lv.id}`);
      if (wave.flag) assert.ok(wave.groups.some((grp) => grp.z === "boss_garland_flag"), `flag bearer L${lv.id}`);
    }
    assert.equal(first.t, TIMINGS.wave[stageIdx === 0 ? "firstWaveTutorialSec" : "firstWaveSec"]);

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

function waveZombieList(wave: WaveDef, startUid: number) {
  let uid = startUid;
  const out: { uid: number; hp: number; armor: number; hypno: boolean; state: string }[] = [];
  for (const grp of wave.groups) {
    for (let k = 0; k < grp.n; k++) {
      const def = ZOMBIES[grp.z];
      out.push({ uid: uid++, hp: def.hp, armor: def.armor, hypno: false, state: "walk" });
    }
  }
  return out;
}

test("budget waves: 8-30 microwaves, 1-3 flags, flag waves heavier, budget grows by stage/location", () => {
  for (const lv of LEVELS) {
    assert.ok(lv.waves.length >= 8 && lv.waves.length <= 30, `wave count L${lv.id}=${lv.waves.length}`);
    assert.ok(lv.flagCount >= 1 && lv.flagCount <= 3, `flag count L${lv.id}`);
    const weights = lv.waves.map((w) => w.groups.reduce((s, grp) => s + ZOMBIES[grp.z].weight * grp.n, 0));
    for (let w = 0; w < lv.waves.length; w++) {
      if (!lv.waves[w].flag || w === 0) continue;
      assert.ok(
        weights[w] > weights[w - 1] * 1.3,
        `flag wave weight L${lv.id} w${w}: ${weights[w]} vs ${weights[w - 1]}`
      );
    }
  }
  const avgWeight = (lv: LevelDef) =>
    lv.waves.reduce((s, w) => s + w.groups.reduce((a, grp) => a + ZOMBIES[grp.z].weight * grp.n, 0), 0) / lv.waves.length;
  // Тот же слот локации: поздний этап тяжелее раннего.
  assert.ok(avgWeight(LEVELS[9]) > avgWeight(LEVELS[0]), "yard stage 10 heavier than stage 1");
  // Крыша тяжелее двора на том же этапе.
  assert.ok(avgWeight(LEVELS[30]) > avgWeight(LEVELS[0]), "roof heavier than yard");
  // Туториальные уровни: первый ряд один, 8 микроволн.
  assert.equal(LEVELS[0].waves.length, 8);
  assert.equal(LEVELS[1].waves.length, 10);
  assert.equal(LEVELS[4].waves.length, 20);
  assert.equal(LEVELS[9].waves.length, 30);
});

test("60% trigger fires after 4.5 s on kill and times out at 24/32 s; never stalls on level 1", () => {
  const lv = LEVELS[0];
  for (let w = 0; w < lv.waves.length - 1; w++) {
    const next = lv.waves[w + 1];
    // 1) Мгновенный снос 100% HP: триггер ровно по таймеру WAVE_MIN_ELAPSED.
    const tracker = createTracker(w);
    const zombies = waveZombieList(lv.waves[w], 1);
    tracker.trackedUids = new Set(zombies.map((z) => z.uid));
    tracker.initialTotalHp = zombies.reduce((s, z) => s + z.hp + z.armor, 0);
    const killed = zombies.map((z) => ({ ...z, hp: 0 }));
    let res: { trigger: boolean; reason: string } = { trigger: false, reason: "none" };
    for (let i = 0; i < 4000 && !res.trigger; i++) {
      tracker.elapsed += 0.025;
      res = shouldTriggerNextWave(tracker, killed, next.flag);
      if (tracker.elapsed < TIMINGS.wave.minElapsedSec - 0.026) assert.equal(res.trigger, false, "no trigger before 4.5 s");
    }
    assert.equal(res.reason, "damage", `damage trigger L1 w${w}`);
    assert.ok(Math.abs(tracker.elapsed - TIMINGS.wave.minElapsedSec) <= 0.03, `min elapsed L1 w${w}: ${tracker.elapsed}`);

    // 2) Ничего не убито: страховочный таймаут 24 с (32 с, если следующая — флаговая).
    const t2 = createTracker(w);
    const alive = waveZombieList(lv.waves[w], 500);
    t2.trackedUids = new Set(alive.map((z) => z.uid));
    t2.initialTotalHp = alive.reduce((s, z) => s + z.hp + z.armor, 0);
    let res2: { trigger: boolean; reason: string } = { trigger: false, reason: "none" };
    for (let i = 0; i < 4000 && !res2.trigger; i++) {
      t2.elapsed += 0.025;
      res2 = shouldTriggerNextWave(t2, alive, next.flag);
    }
    const expected = next.flag ? TIMINGS.wave.maxWaitFlagSec : TIMINGS.wave.maxWaitNormalSec;
    assert.equal(res2.reason, "timeout", `timeout L1 w${w}`);
    assert.ok(Math.abs(t2.elapsed - expected) <= 0.03, `timeout at ${expected} L1 w${w}: ${t2.elapsed}`);
  }
});

test("WAVE_TUNING='pvz' switches to decomp numbers (0.50-0.65, 4.0 s, banner 7.5 s)", () => {
  const prev = GAME_CONSTANTS.WAVE_TUNING;
  (GAME_CONSTANTS as { WAVE_TUNING: WaveTuningSource }).WAVE_TUNING = "pvz";
  try {
    assert.equal(rollTriggerThreshold(() => 0), 0.5);
    assert.equal(rollTriggerThreshold(() => 1), 0.65);
    assert.ok(Math.abs(rollTriggerThreshold(() => 0.5) - 0.575) < 1e-9);
    const t = waveTuning(0.55);
    assert.equal(t.source, "pvz");
    assert.equal(t.minElapsedSec, 4.0);
    assert.equal(t.flagBannerSec, 7.5);

    const tracker = createTracker(0, () => 0.5); // порог 0.575, минимум 4.0 с
    tracker.trackedUids = new Set([1]);
    tracker.initialTotalHp = 200;
    // снесено 55% (< 57.5%) — не срабатывает даже после 4.0 с
    tracker.elapsed = 4.0;
    assert.deepEqual(shouldTriggerNextWave(tracker, [zombie(1, 90)], false), { trigger: false, reason: "none" });
    // снесено 60% (>= 57.5%) — срабатывает на 4.0 с
    assert.deepEqual(shouldTriggerNextWave(tracker, [zombie(1, 80)], false), { trigger: true, reason: "damage" });
  } finally {
    (GAME_CONSTANTS as { WAVE_TUNING: WaveTuningSource }).WAVE_TUNING = prev;
  }
  assert.equal(GAME_CONSTANTS.WAVE_TUNING, "spec");
  assert.equal(rollTriggerThreshold(() => 0), 0.6);
  assert.equal(waveTuning(0.6).minElapsedSec, 4.5);
  assert.equal(waveTuning(0.6).flagBannerSec, 2.2);
});

const emptyCell = (over: Partial<CellState> = {}): CellState => ({
  pot: false,
  lily: false,
  plantId: null,
  armor: 0,
  grave: false,
  ...over,
});

test("checkPlacement: enabledRows, crater 90 s, water/roof/grave rules, pot/lily HP", () => {
  // enabledRows: 1-1 только ряд [2]
  assert.equal(checkPlacement("sunflower", emptyCell(), "yard", 0, [2]), "wrong-cell");
  assert.equal(checkPlacement("sunflower", emptyCell(), "yard", 2, [2]), "ok");
  // кратер Судьбогриба блокирует всё, в т.ч. горшок/кувшинку
  assert.equal(checkPlacement("sunflower", emptyCell({ craterT: 90 }), "yard", 2, [2]), "blocked");
  assert.equal(checkPlacement("flower_pot", emptyCell({ craterT: 1 }), "roof", 2), "blocked");
  assert.equal(checkPlacement("lily_pad", emptyCell({ craterT: 1 }), "pool", 2), "blocked");
  // крыша: без горшка нельзя, с горшком можно
  assert.equal(checkPlacement("sunflower", emptyCell(), "roof", 2), "needs-pot");
  assert.equal(checkPlacement("sunflower", emptyCell({ pot: true, potHp: TIMINGS.defense.potHp }), "roof", 2), "ok");
  assert.equal(checkPlacement("flower_pot", emptyCell(), "roof", 2), "ok");
  assert.equal(checkPlacement("flower_pot", emptyCell(), "yard", 2), "wrong-cell");
  // бассейн: вода требует кувшинку, кувшинка только в воду
  assert.equal(checkPlacement("sunflower", emptyCell(), "pool", 2), "needs-lily");
  assert.equal(checkPlacement("sunflower", emptyCell({ lily: true, lilyHp: TIMINGS.defense.lilyHp }), "pool", 2), "ok");
  assert.equal(checkPlacement("lily_pad", emptyCell(), "pool", 3), "ok");
  assert.equal(checkPlacement("lily_pad", emptyCell(), "yard", 2), "wrong-cell");
  assert.equal(checkPlacement("sunflower", emptyCell(), "pool", 0), "ok");
  // сугроб: обычное растение нельзя, Могилоед — только на сугроб
  assert.equal(checkPlacement("sunflower", emptyCell({ grave: true }), "night", 2), "blocked");
  assert.equal(checkPlacement("grave_buster", emptyCell({ grave: true }), "night", 2), "ok");
  assert.equal(checkPlacement("grave_buster", emptyCell(), "night", 2), "wrong-cell");
  // апгрейд требует базу
  assert.equal(checkPlacement("gatling_pea", emptyCell(), "yard", 2), "no-target");
  assert.equal(checkPlacement("gatling_pea", emptyCell({ plantId: "peashooter" }), "yard", 2), "blocked");
  assert.equal(checkPlacement("gatling_pea", emptyCell({ plantId: "repeater" }), "yard", 2), "ok");
  assert.equal(checkPlacement("cattail", emptyCell({ lily: true }), "pool", 2), "ok");
  // значения HP из ТЗ §14.2
  assert.equal(TIMINGS.defense.potHp, 300);
  assert.equal(TIMINGS.defense.lilyHp, 300);
  assert.equal(PLANTS.garlic.hp, 400);
  assert.equal(TIMINGS.defense.craterSec, GAME_CONSTANTS.DOOM_LEAVES_CRATER_SEC);
});

test("startCd and slots: heavy cards start at 65% cd; slots 6->9", () => {
  assert.equal(START_CD_PVZ_RATIO, 0.65);
  assert.equal(TIMINGS.progression.startCdRatio, START_CD_PVZ_RATIO);
  for (const [id, ratio] of Object.entries(START_CD_RATIO)) {
    assert.equal(ratio, 0.65, `ratio ${id}`);
    assert.ok(PLANTS[id], `plant exists ${id}`);
  }
  assert.equal(START_CD_RATIO.cherry_bomb, 0.65);
  assert.equal(START_CD_RATIO.sunflower, undefined);
  assert.equal(Math.round(PLANTS.cherry_bomb.cd * START_CD_RATIO.cherry_bomb), 33);
  assert.equal(getMaxSeedSlots(1, false, 0), 6);
  assert.equal(getMaxSeedSlots(10, false, 0), 6);
  assert.equal(getMaxSeedSlots(11, false, 0), 7);
  assert.equal(getMaxSeedSlots(21, false, 0), 8);
  assert.equal(getMaxSeedSlots(31, false, 0), 9);
  assert.equal(getMaxSeedSlots(30, true, 0), 9);
  for (const lv of LEVELS) assert.equal(lv.maxSlots, getMaxSeedSlots(lv.id, false, 0), `maxSlots L${lv.id}`);
  assert.equal(LEVELS[0].sun, 50);
  assert.deepEqual(LEVELS[0].enabledRows, [2]);
  assert.equal(LEVELS[0].maxSlots, 6);
});

test("level 1 wave trace (log + .artifacts/waves_level1.txt)", () => {
  const lv = LEVELS[0];
  const lines: string[] = [];
  lines.push(
    `Уровень ${lv.id}: «${lv.title}» (${lv.loc}), старт ${lv.sun} солнца, ряды [${lv.enabledRows.join(", ")}], ` +
      `слотов ${lv.maxSlots}, флагов ${lv.flagCount}, волн ${lv.waves.length}`
  );
  let totalWeight = 0;
  lv.waves.forEach((w, i) => {
    const groups = w.groups
      .map((grp) => {
        const def = ZOMBIES[grp.z];
        const row = grp.row !== undefined ? `ряд ${grp.row}` : "случайный ряд";
        return `${grp.z} x${grp.n} (вес ${(def.weight * grp.n).toFixed(1)}, ${row}, gap ${grp.gap ?? 1.3})`;
      })
      .join("; ");
    const weight = w.groups.reduce((s, grp) => s + ZOMBIES[grp.z].weight * grp.n, 0);
    totalWeight += weight;
    lines.push(
      `Волна ${i + 1}/${lv.waves.length} · ${w.flag ? "ФЛАГ" : "обычная"} · t=${w.t}с (страховка) · ` +
        `вес ${weight.toFixed(1)} · ${groups}`
    );
  });
  lines.push(`Итого вес угрозы: ${totalWeight.toFixed(1)}`);
  const text = lines.join("\n");
  console.log("\n" + text + "\n");

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const out = path.join(root, ".artifacts", "waves_level1.txt");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, text + "\n", "utf8");
  assert.equal(fs.existsSync(out), true);
  assert.equal(lines.length, lv.waves.length + 2);
  assert.ok(lv.waves[0].groups[0].row === 2, "1-1 first wave spawns in the only open row [2]");
  assert.equal(lv.waves[lv.waves.length - 1].flag, true, "level 1 ends with its single flag wave");
});
