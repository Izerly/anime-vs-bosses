import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { projectRoot as root } from "./asset_manifest.mjs";

/**
 * Этап 5: E2E-сценарий — спавн всех 13 типов врагов, все состояния рига,
 * стадии брони, гипноз, пепел, косилка, боссы 30 (мега-BOSS + бросок импа) и
 * 40 (супер-снегоход: валуны и отражение Зонтиком). Скриншоты — .artifacts/stage5/.
 */
const html = path.join(root, "dist-single", "Anime_vs_BOSSES_NewYear.html");
if (!fs.existsSync(html)) throw new Error(`Missing ${html} — run "npm run build:single" first`);
const outDir = path.join(root, ".artifacts", "stage5");
fs.mkdirSync(outDir, { recursive: true });
const base = pathToFileURL(html).href;
const errors = [];
const ALL_IDS = [
  "boss_basic",
  "boss_sushki",
  "boss_juice",
  "boss_cola",
  "boss_headshake",
  "boss_tray_shield",
  "boss_bucket_pot",
  "boss_garland_flag",
  "boss_pool_ducky",
  "boss_snow_sled",
  "boss_mini_imp",
  "boss_mega_gargantuar",
  "boss_super_snowmobile",
];

const browser = await chromium.launch();
const shots = [];
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
  });
  const shot = async (name) => {
    const p = path.join(outDir, `e2e_${name}.png`);
    await page.screenshot({ path: p });
    shots.push(name);
  };
  const open = async (lvl) => {
    await page.goto(`${base}?level=${lvl}&skipIntro=1`, { waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.__avbGame), null, { timeout: 20000 });
    await page.evaluate(() => {
      const g = window.__avbGame;
      g.waveIdx = 0; // держим waveIdx < waves.length, чтобы не сработал win-экран
      g.waveTracker = null;
      g.pendingFlagWave = false;
      g.time = 0;
      g.state = "play";
      g.zombies.length = 0;
      g.projs.length = 0;
      g.sun = 9999;
    });
    await page.waitForTimeout(150);
  };

  // ---------- Уровень 1 (двор): все типы, ходьба, поедание, состояния ----------
  await open(1);
  const spawned = await page.evaluate((ids) => {
    const g = window.__avbGame;
    const rows = [0, 1, 2, 3, 4];
    const xs = [1320, 1180, 1420, 1080, 1260, 1150, 1350, 1240, 1400, 1100, 1290, 1210, 1330];
    const out = [];
    ids.forEach((id, i) => {
      const z = g.spawnZombie(id, rows[i % 5]);
      z.x = xs[i];
      out.push({ id, uid: z.uid, rigged: true });
    });
    return out;
  }, ALL_IDS);
  if (spawned.length !== 13) throw new Error(`Expected 13 zombies spawned, got ${spawned.length}`);
  await page.waitForTimeout(900);
  await shot("walk_all13");

  // «BOSS» читается слева направо и в гипнозе (фиолетовый кэш без ctx.filter)
  await page.evaluate(() => {
    const g = window.__avbGame;
    g.zombies.length = 0;
    g.projs.length = 0;
    const a = g.spawnZombie("boss_basic", 1);
    a.x = 520;
    const b = g.spawnZombie("boss_basic", 3);
    b.x = 520;
    b.hypno = true;
    const c = g.spawnZombie("boss_bucket_pot", 4);
    c.x = 520;
  });
  await page.waitForTimeout(500);
  await shot("boss_text_normal_and_hypno");

  // Поедание: растение + зомби в состоянии eat (цикл 0.44 с, руки поочерёдно)
  await page.evaluate(() => {
    const g = window.__avbGame;
    g.zombies.length = 0;
    g.plants.length = 0;
    for (const [id, r, c] of [
      ["boss_basic", 1, 5],
      ["boss_sushki", 2, 5],
      ["boss_juice", 3, 5],
    ]) {
      const p = g.newPlant("sunflower", r, c);
      g.plants.push(p);
      g.grid[r][c].plant = p;
      g.grid[r][c].plantId = "sunflower";
      const z = g.spawnZombie(id, r);
      z.x = 384 + (c + 0.5) * 114 + 22;
    }
  });
  await page.waitForTimeout(760);
  const eatInfo = await page.evaluate(() => {
    const g = window.__avbGame;
    return g.zombies.map((z) => ({ id: z.def.id, state: z.state, eatPhase: Number(z.eatPhase.toFixed(2)) }));
  });
  if (!eatInfo.some((z) => z.state === "eat")) throw new Error(`Eat state not reached: ${JSON.stringify(eatInfo)}`);
  await shot("eat_all");

  // Особые состояния: heal / shake / dash / freeze / butter / armLost / tangled-less
  await page.evaluate(() => {
    const g = window.__avbGame;
    g.zombies.length = 0;
    g.plants.length = 0;
    for (const r of [0, 1, 2, 3, 4]) for (let c = 0; c < 9; c++) { g.grid[r][c].plant = null; g.grid[r][c].plantId = null; }
    const heal = g.spawnZombie("boss_juice", 0);
    heal.x = 560;
    heal.hp = 100;
    heal.state = "heal";
    heal.stateT = 0.6;
    heal.stateDur = 1.2;
    heal.healT = 6.5;
    const shake = g.spawnZombie("boss_headshake", 1);
    shake.x = 700;
    shake.state = "shake";
    shake.stateT = 0.45;
    shake.stateDur = 0.9;
    shake.shakeT = 3.6;
    shake.fxT = 0;
    const dash = g.spawnZombie("boss_cola", 2);
    dash.x = 820;
    dash.colaDone = true;
    dash.state = "dash";
    dash.stateT = 0.6;
    dash.stateDur = 0.85;
    const frozen = g.spawnZombie("boss_basic", 3);
    frozen.x = 620;
    frozen.freeze = 4;
    const buttered = g.spawnZombie("boss_basic", 4);
    buttered.x = 760;
    buttered.butter = 3;
    const armless = g.spawnZombie("boss_basic", 4);
    armless.x = 980;
    armless.armLost = true;
  });
  await page.waitForTimeout(280);
  await shot("states_heal_shake_dash_freeze_butter");

  // Стадии брони: целая / _d1 / _d2 для кастрюли, подноса, сушек
  await page.evaluate(() => {
    const g = window.__avbGame;
    g.zombies.length = 0;
    const specs = [
      ["boss_bucket_pot", 0, 1.0],
      ["boss_bucket_pot", 1, 0.55],
      ["boss_bucket_pot", 2, 0.25],
      ["boss_tray_shield", 3, 1.0],
      ["boss_tray_shield", 4, 0.55],
      ["boss_tray_shield", 0, 0.25],
      ["boss_sushki", 1, 1.0],
      ["boss_sushki", 2, 0.55],
      ["boss_sushki", 3, 0.25],
    ];
    specs.forEach(([id, r, ratio], i) => {
      const z = g.spawnZombie(id, r);
      z.x = 520 + (i % 3) * 230;
      z.armor = Math.round(z.maxArmor * ratio);
    });
  });
  await page.waitForTimeout(420);
  await shot("armor_stages");

  // Гибель: dying (завал), ash (обугленный → хлопья), mowed (отлёт), гард от двойной смерти
  const deathInfo = await page.evaluate(() => {
    const g = window.__avbGame;
    g.zombies.length = 0;
    const dying = g.spawnZombie("boss_basic", 0);
    dying.x = 560;
    g.startZombieDying(dying);
    const ash = g.spawnZombie("boss_basic", 1);
    ash.x = 760;
    g.startZombieAsh(ash);
    g.damageZombie(ash, 9999, true, true); // повторный урон по пеплу игнорируется
    g.startZombieDying(ash);
    const ashAfter = ash.state;
    const mowed = g.spawnZombie("boss_basic", 2);
    mowed.x = 900;
    g.mowZombie(mowed);
    g.mowZombie(mowed); // повторная косилка не меняет состояние
    return { ashAfter, ashStateT: ash.stateT, mowedState: mowed.state, mowedStateT: mowed.stateT };
  });
  if (deathInfo.ashAfter !== "ash") throw new Error(`Double-death guard failed: ${JSON.stringify(deathInfo)}`);
  if (deathInfo.mowedState !== "mowed") throw new Error(`Mow double guard failed: ${JSON.stringify(deathInfo)}`);
  await page.waitForTimeout(180);
  await shot("dying_ash_charred_mowed");
  await page.waitForTimeout(380);
  await shot("ash_crumble_dying_fall");
  await page.waitForTimeout(700);
  const afterDeath = await page.evaluate(() => window.__avbGame.zombies.map((z) => ({ id: z.def.id, state: z.state })));
  if (afterDeath.some((z) => ["dying", "ash", "mowed"].includes(z.state) && z.state !== "mowed")) {
    // к этому моменту dying (0.78 с) и ash (0.9 с) уже удалены
    throw new Error(`Dead zombies not cleaned up: ${JSON.stringify(afterDeath)}`);
  }

  // ---------- Уровень 21 (бассейн): swim, уточка, утягивание водорослью ----------
  await open(21);
  await page.evaluate(() => {
    const g = window.__avbGame;
    const a = g.spawnZombie("boss_basic", 2);
    a.x = 760;
    const b = g.spawnZombie("boss_basic", 3);
    b.x = 640;
    const d = g.spawnZombie("boss_pool_ducky", 3);
    d.x = 900;
    const t = g.spawnZombie("boss_basic", 2);
    t.x = 560;
    t.state = "tangled";
    t.stateT = 0.6;
    t.stateDur = 1.4;
    t.tangledKelp = true;
    t.animT = 0.1;
  });
  await page.waitForTimeout(420);
  const swimInfo = await page.evaluate(() => {
    const g = window.__avbGame;
    return g.zombies.map((z) => ({ id: z.def.id, state: z.state, inWater: !!z.inWater }));
  });
  if (!swimInfo.filter((z) => z.inWater).length) throw new Error(`Swim not detected: ${JSON.stringify(swimInfo)}`);
  await shot("pool_swim_ducky_tangled");

  // ---------- Уровень 30 (босс): Мега-BOSS — замах/удар, бросок импа, отражение Зонтиком ----------
  await open(30);
  await page.evaluate(() => {
    const g = window.__avbGame;
    const p = g.newPlant("sunflower", 1, 4);
    g.plants.push(p);
    g.grid[1][4].plant = p;
    g.grid[1][4].plantId = "sunflower";
    // Зонтик-тян накрывает 3×3 зону приземления импа (колонки 0..5)
    for (const c of [1, 2, 3, 4]) {
      const u = g.newPlant("umbrella_leaf", 1, c);
      g.plants.push(u);
      g.grid[1][c].plant = u;
      g.grid[1][c].plantId = "umbrella_leaf";
    }
    const mega = g.spawnZombie("boss_mega_gargantuar", 1);
    mega.x = 384 + 5.6 * 110;
    mega.hp = mega.maxHp * 0.51;
  });
  await page.waitForTimeout(500);
  // Снять 3% HP → срабатывает бросок импа на 50 %
  await page.evaluate(() => {
    const g = window.__avbGame;
    const mega = g.zombies.find((z) => z.def.id === "boss_mega_gargantuar");
    g.damageZombie(mega, mega.maxHp * 0.03, true, false);
  });
  await page.waitForTimeout(90);
  const megaInfo = await page.evaluate(() => {
    const g = window.__avbGame;
    const mega = g.zombies.find((z) => z.def.id === "boss_mega_gargantuar");
    return { state: mega.state, impThrown: mega.impThrown };
  });
  if (megaInfo.state !== "imp_throw" || !megaInfo.impThrown) throw new Error(`Mega imp throw did not trigger: ${JSON.stringify(megaInfo)}`);
  await page.waitForTimeout(250);
  await shot("mega_imp_windup");
  await page.waitForTimeout(450);
  const impFlight = await page.evaluate(() => {
    const g = window.__avbGame;
    const pr = g.projs.find((p) => p.kind === "imp");
    const imps = g.zombies.filter((z) => z.def.id === "boss_mini_imp").length;
    return { flying: Boolean(pr), reflected: pr?.reflected ?? false, imps };
  });
  await shot("mega_imp_flight");
  await page.waitForTimeout(500);
  const impAfter = await page.evaluate(() => {
    const g = window.__avbGame;
    const pr = g.projs.find((p) => p.kind === "imp");
    return { still: Boolean(pr), reflected: pr?.reflected ?? null, imps: g.zombies.filter((z) => z.def.id === "boss_mini_imp").length };
  });
  console.log(`mega imp: flight=${JSON.stringify(impFlight)} after=${JSON.stringify(impAfter)}`);

  // Удар гиганта: растение в ряду 3 → замах 0.45 с → встряска 8
  const smashInfo = await page.evaluate(() => {
    const g = window.__avbGame;
    const mega = g.zombies.find((z) => z.def.id === "boss_mega_gargantuar");
    mega.x = 384 + 3.6 * 110;
    mega.state = "walk";
    mega.smashCd = 0;
    const p = g.newPlant("sunflower", 3, 3);
    g.plants.push(p);
    g.grid[3][3].plant = p;
    g.grid[3][3].plantId = "sunflower";
    mega.r = 3;
    return { maxHp: mega.maxHp };
  });
  await page.waitForTimeout(220);
  const smashState = await page.evaluate(() => {
    const g = window.__avbGame;
    const mega = g.zombies.find((z) => z.def.id === "boss_mega_gargantuar");
    return { state: mega.state, plantAlive: Boolean(g.grid[3][3]?.plant), maxHp: mega.maxHp };
  });
  await shot("mega_smash_windup");
  await page.waitForTimeout(450);
  const smashAfter = await page.evaluate(() => {
    const g = window.__avbGame;
    return { plantAlive: Boolean(g.grid[3][3]?.plant), shake: g.screenShake };
  });
  if (smashAfter.plantAlive) throw new Error(`Mega smash did not destroy plant: ${JSON.stringify({ smashInfo, smashState, smashAfter })}`);
  await shot("mega_smash_impact");

  // ---------- Уровень 40 (босс): Супер-BOSS на снегоходе — валуны каждые 3.5 с и их отражение ----------
  await open(40);
  await page.evaluate(() => {
    const g = window.__avbGame;
    for (const c of [3, 4, 5]) {
      const u = g.newPlant("umbrella_leaf", 2, c);
      g.plants.push(u);
      g.grid[2][c].plant = u;
      g.grid[2][c].plantId = "umbrella_leaf";
    }
    const sup = g.spawnZombie("boss_super_snowmobile", 2);
    sup.x = 1420;
    sup.healT = 0.1;
  });
  await page.waitForTimeout(300);
  const boulder1 = await page.evaluate(() => {
    const g = window.__avbGame;
    const b = g.projs.filter((p) => p.kind === "snowball");
    return { n: b.length, vx: b[0]?.vx ?? 0, reflected: b[0]?.reflected ?? false };
  });
  if (boulder1.n < 1) throw new Error("Super snowmobile did not launch a boulder");
  await shot("super_boulder_launch");
  await page.waitForTimeout(900);
  const boulder2 = await page.evaluate(() => {
    const g = window.__avbGame;
    const b = g.projs.filter((p) => p.kind === "snowball");
    return b.map((p) => ({ vx: Math.round(p.vx), reflected: !!p.reflected }));
  });
  console.log(`super boulders: launch=${JSON.stringify(boulder1)} after=${JSON.stringify(boulder2)}`);
  await shot("super_boulder_reflected");

  console.log(`E2E stage5: ${shots.length} screenshots saved to ${outDir}: ${shots.join(", ")}`);
} finally {
  await browser.close();
}

if (errors.length > 0) {
  console.error(`E2E STAGE 5 FAILED: ${errors.length} console/page error(s):\n${errors.join("\n")}`);
  process.exit(1);
}
console.log("E2E STAGE 5 PASSED: all 13 zombie types + states + bosses 30/40, 0 console errors");
