import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = "C:\\Users\\pport\\.gemini\\antigravity\\scratch\\anime-vs-bosses";
const layouts = JSON.parse(fs.readFileSync(path.join(root, "public", "assets", "sprites", "grid_layouts.json"), "utf8"));
const unitsDir = path.join(root, "public", "assets", "sprites", "units");

const CANVAS_W = 1600;
const CANVAS_H = 900;
const GRID_COLS = 9;

// Mirror exact geometry in src/game/grid.ts
function getGridGeometry(loc) {
  const rows = loc === "pool" ? 6 : 5;
  if (loc === "pool") {
    return { gridX: 384, gridY: 178, gridW: 990, gridH: 690, cellW: 110, cellH: 115, rows };
  }
  if (loc === "night") {
    return { gridX: 378, gridY: 146, gridW: 1053, gridH: 720, cellW: 117, cellH: 144, rows };
  }
  if (loc === "roof") {
    return { gridX: 274, gridY: 228, gridW: 1152, gridH: 600, cellW: 128, cellH: 120, rows };
  }
  return { gridX: 384, gridY: 186, gridW: 1026, gridH: 660, cellW: 114, cellH: 660 / rows, rows };
}

for (const loc of ["yard", "night", "pool", "roof"]) {
  const g = getGridGeometry(loc);
  const lay = layouts[loc];
  assert.deepEqual(
    { gridX: g.gridX, gridY: g.gridY, gridW: g.gridW, gridH: g.gridH, rows: g.rows },
    { gridX: lay.gridX, gridY: lay.gridY, gridW: lay.gridW, gridH: lay.gridH, rows: lay.rows },
    `grid_layouts.json matches runtime geometry for ${loc}`
  );
  assert.equal(g.gridW / CANVAS_W >= 0.61, true, `${loc} grid width covers >=61% of screen`);
  assert.equal(g.gridH / CANVAS_H >= (loc === "roof" ? 0.66 : 0.73), true, `${loc} grid height covers >=66%/73% of screen`);
  assert.equal(Number.isInteger(g.cellW), true, `${loc} cellW is exact integer`);
  assert.equal(Number.isInteger(g.cellH), true, `${loc} cellH is exact integer`);

  const mowerX = g.gridX - 54;
  assert.equal(mowerX > 210 && mowerX < g.gridX, true, `${loc} patio offset stays inside left margin`);
  for (let r = 0; r < g.rows; r++) {
    const fy = g.gridY + (r + 0.88) * g.cellH;
    assert.equal(fy > g.gridY && fy < g.gridY + g.gridH, true, `${loc} row ${r} footY inside grid`);
  }
}

// Verify Step 2 damaged/chewing variants & all 45 plants + 12 zombies exist as PNGs
const requiredUnits = [
  "sunflower", "peashooter", "snow_pea", "wall_nut", "wall_nut_d1", "wall_nut_d2",
  "potato_mine", "cherry_bomb", "meme_dog", "meme_dog_chew", "meme_dog_bite", "cattail", "gloom_shroom",
  "winter_melon", "winter_melon_proj", "gatling_pea", "twin_sunflower", "lily_pad", "flower_pot", "pot_icon",
  "melon_pult", "cabbage_pult", "kernel_pult", "tall_nut", "tall_nut_d1", "tall_nut_d2", "torchwood", "starfruit",
  "cabbage_arm", "kernel_arm", "melon_arm", "winter_arm",
  "pumpkin", "pumpkin_back", "pumpkin_front", "pumpkin_back_d1", "pumpkin_front_d1", "pumpkin_back_d2", "pumpkin_front_d2",
  "boss_basic", "boss_basic_armless", "boss_basic_headless", "boss_mini_imp", "boss_ash",
  "zombie_arm", "zombie_head", "debris_pot", "debris_tray",
  "boss_sushki", "boss_sushki_d1", "boss_sushki_d2", "boss_sushki_armless", "boss_sushki_headless",
  "boss_juice", "boss_juice_armless", "boss_juice_headless", "boss_cola", "boss_cola_armless", "boss_cola_headless",
  "boss_headshake", "boss_headshake_armless", "boss_headshake_headless",
  "boss_tray_shield", "boss_tray_shield_d1", "boss_tray_shield_d2",
  "boss_bucket_pot", "boss_bucket_pot_d1", "boss_bucket_pot_d2",
  "boss_garland_flag", "boss_garland_flag_armless", "boss_garland_flag_headless",
  "boss_pool_ducky", "boss_snow_sled", "boss_mega_gargantuar", "boss_super_snowmobile",
  "mower_lawn", "mower_pool", "mower_roof",
  "pea", "snow_pea_proj", "cabbage", "melon", "butter", "kernel", "fume", "star_proj", "spike_proj", "snowball_boss", "sun",
];
for (const u of requiredUnits) {
  assert.equal(fs.existsSync(path.join(unitsDir, `${u}.png`)), true, `Required unit PNG exists: ${u}.png`);
}

// Stage 3: снаряды и солнце — 128x128 (читаем width/height из IHDR PNG)
function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}
for (const u of ["pea", "snow_pea_proj", "cabbage", "melon", "winter_melon_proj", "snowball_boss", "fume", "kernel", "butter", "star_proj", "spike_proj", "sun"]) {
  const { w, h } = pngSize(path.join(unitsDir, `${u}.png`));
  assert.equal(w === 128 && h === 128, true, `Projectile ${u}.png is 128x128 (got ${w}x${h})`);
}

// Verify all 40 levels & 4 locations exist in src/config/levels.ts
const levelsSrc = fs.readFileSync(path.join(root, "src", "config", "levels.ts"), "utf8");
assert.equal(levelsSrc.includes("for (let id = 1; id <= 40; id++)"), true, "40 campaign levels loop present");
for (const loc of ["yard", "night", "pool", "roof"]) {
  assert.equal(levelsSrc.includes(`${loc}:`), true, `Location ${loc} defined`);
}

// Stage 2: docs/PVZ_TIMINGS.md and src/config/timings.ts must stay in sync (anchors).
const timingsSrc = fs.readFileSync(path.join(root, "src", "config", "timings.ts"), "utf8");
const timingKeys = [
  "PVZ_TICK_HZ",
  "eatCycleSec",
  "armDropHpRatio",
  "dyingSec",
  "debrisGravity",
  "debrisBounce",
  "catapultIntervalSec",
  "catapultWindupSec",
  "catapultThrowSec",
  "catapultSpringSec",
  "shooterIntervalSec",
  "repeaterShotGapSec",
  "gatlingShotGapSec",
  "sunflowerIntervalSec",
  "sunflowerFirstSec",
  "skyBaseSec",
  "skyStepSec",
  "skyMaxSec",
  "startCdRatio",
  "secPerCellForVelX",
  "zombieSpeedPxPerSec",
];
for (const key of timingKeys) {
  const present = timingsSrc.includes(`${key}:`) || timingsSrc.includes(`${key} =`) || timingsSrc.includes(`${key}(`);
  assert.equal(present, true, `timings.ts contains ${key}`);
}
const timingsDocPath = path.join(root, "docs", "PVZ_TIMINGS.md");
assert.equal(fs.existsSync(timingsDocPath), true, "docs/PVZ_TIMINGS.md exists");
const timingsDoc = fs.readFileSync(timingsDocPath, "utf8");
for (const ref of [
  "Board.cpp:5471",
  "Board.cpp:5503",
  "Board.cpp:5481",
  "Board.cpp:5343",
  "GameConstants.h:39",
  "Plant.cpp:933",
  "Plant.cpp:1024",
  "Zombie.cpp:1146",
  "Zombie.cpp:3790",
  "Zombie.h:33",
]) {
  assert.equal(timingsDoc.includes(ref), true, `docs/PVZ_TIMINGS.md references ${ref}`);
}
for (const section of ["## 1. Волны", "## 2. Экономика солнца", "## 3. Прогрессия", "## 4. Зомби", "## 5. Растения", "## 7. Расхождения ТЗ"]) {
  assert.equal(timingsDoc.includes(section), true, `docs/PVZ_TIMINGS.md has section ${section}`);
}

// Stage 5: послойный риг зомби (13 баз × 6 слоёв + дельта-слои брони _d1/_d2)
const rigBases = [
  "boss_basic", "boss_cola", "boss_headshake", "boss_bucket_pot", "boss_tray_shield",
  "boss_garland_flag", "boss_pool_ducky", "boss_snow_sled", "boss_mega_gargantuar",
  "boss_super_snowmobile", "boss_sushki", "boss_juice", "boss_mini_imp",
];
const rigParts = ["leg_back", "leg_front", "arm_back", "arm_front", "head", "torso"];
for (const b of rigBases) {
  for (const p of rigParts) {
    assert.equal(fs.existsSync(path.join(unitsDir, `${b}_${p}.png`)), true, `Rig layer exists: ${b}_${p}.png`);
  }
}
for (const extra of [
  "boss_bucket_pot_d1_head", "boss_bucket_pot_d2_head",
  "boss_tray_shield_d1_arm_back", "boss_tray_shield_d2_arm_back",
  "boss_sushki_d1_head", "boss_sushki_d2_head", "boss_sushki_d1_torso", "boss_sushki_d2_torso",
]) {
  assert.equal(fs.existsSync(path.join(unitsDir, `${extra}.png`)), true, `Armor stage rig layer exists: ${extra}.png`);
}

// Stage 5.3/5.5: никаких текстовых заглушек поверх зомби и ежекадрового ctx.filter
const engineSrc = fs.readFileSync(path.join(root, "src", "game", "GameEngine.ts"), "utf8");
for (const legacy of ["💖 СВОЙ!", "бррр-бл-бл!", "хлюп-сёрб!", "ПШШШ!", "Хлюп! +HP", "Фи, чеснок!", "Сани сломаны!", "ctx.filter =", "hue-rotate"]) {
  assert.equal(engineSrc.includes(legacy), false, `GameEngine.ts must not contain legacy zombie stub: ${legacy}`);
}
assert.equal(engineSrc.includes("drawSkinnedRig("), true, "GameEngine draws zombies via RigRenderer.drawSkinnedRig");
assert.equal(engineSrc.includes("isDeadOrDying"), true, "GameEngine guards double death via isDeadOrDying");
assert.equal(fs.existsSync(path.join(root, "src", "game", "zombieAnim.ts")), true, "zombieAnim.ts exists");

console.log("ALL STEP 2 LOGIC, ASSET & LAYOUT TESTS PASSED!");
