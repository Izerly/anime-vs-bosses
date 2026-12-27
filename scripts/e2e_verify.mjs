import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { projectRoot as root } from "./asset_manifest.mjs";

/** Проверка однофайловой сборки с диска (file:///): меню + уровни 1, 5, 15, 26, 34, 40. */
const html = path.join(root, "dist-single", "Anime_vs_BOSSES_NewYear.html");
if (!fs.existsSync(html)) {
  throw new Error(`Missing ${html} — run "npm run build:single" first`);
}

const outDir = path.join(root, ".artifacts", "e2e");
fs.mkdirSync(outDir, { recursive: true });

const LEVELS = [1, 5, 15, 26, 34, 40];
const base = pathToFileURL(html).href;
const errors = [];
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
  });

  await page.goto(base, { waitUntil: "load" });
  await page.waitForSelector(".mm", { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outDir, "menu.png") });
  console.log("menu: ok");

  for (const lvl of LEVELS) {
    await page.goto(`${base}?level=${lvl}&skipIntro=1`, { waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.__avbGame), null, { timeout: 20000 });
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => {
      const g = window.__avbGame;
      const canvas = document.querySelector("canvas");
      return {
        state: g?.state,
        level: g?.level?.id,
        waves: g?.level?.waves?.length ?? 0,
        flags: g?.level?.flagCount ?? 0,
        sun: g?.sun ?? -1,
        enabledRows: g?.level?.enabledRows ?? [],
        slots: g?.seeds?.length ?? 0,
        maxSlots: g?.level?.maxSlots ?? 0,
        canvasW: canvas?.width ?? 0,
        canvasH: canvas?.height ?? 0,
      };
    });
    if (info.level !== lvl) throw new Error(`Level ${lvl}: expected level id ${lvl}, got ${JSON.stringify(info)}`);
    if (info.canvasW !== 1600 || info.canvasH !== 900) throw new Error(`Level ${lvl}: unexpected canvas ${info.canvasW}x${info.canvasH}`);
    await page.screenshot({ path: path.join(outDir, `level_${String(lvl).padStart(2, "0")}.png`) });
    console.log(`level ${lvl}: ok (${info.waves} waves, ${info.flags} flags, sun=${info.sun}, maxSlots=${info.maxSlots}, deck=${info.slots}, state=${info.state})`);

    if (lvl === 1) {
      if (info.sun !== 50) throw new Error(`Level 1: expected 50 start sun, got ${info.sun}`);
      if (JSON.stringify(info.enabledRows) !== "[2]") throw new Error(`Level 1: expected rows [2], got ${JSON.stringify(info.enabledRows)}`);
      if (info.maxSlots !== 6) throw new Error(`Level 1: expected 6 seed slots, got ${info.maxSlots}`);
      if (info.slots > info.maxSlots) throw new Error(`Level 1: deck ${info.slots} exceeds maxSlots ${info.maxSlots}`);
      // 60%-триггер: запускаем первую волну, роняем HP волны ниже 40% и выставляем elapsed >= 4.5 c.
      const trig = await page.evaluate(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const g = window.__avbGame;
        g.time = Math.max(g.time, g.level.waves[0].t);
        await sleep(250);
        const afterFirst = g.waveIdx;
        for (const z of g.zombies) {
          z.hp = 1;
          z.armor = 0;
        }
        if (g.waveTracker) g.waveTracker.elapsed = 5;
        await sleep(300);
        return { afterFirst, afterTrigger: g.waveIdx, state: g.state, zombies: g.zombies.length };
      });
      if (trig.afterFirst < 1) throw new Error(`Level 1: first wave did not spawn: ${JSON.stringify(trig)}`);
      if (trig.afterTrigger < 2) throw new Error(`Level 1: 60% trigger did not start next wave: ${JSON.stringify(trig)}`);
      console.log(`level 1 trigger: ok (${JSON.stringify(trig)})`);
    }
  }
} finally {
  await browser.close();
}

if (errors.length > 0) {
  console.error(`E2E FAILED: ${errors.length} console/page error(s):\n${errors.join("\n")}`);
  process.exit(1);
}
console.log(`E2E PASSED: menu + ${LEVELS.length} levels, screenshots in ${outDir}, 0 console errors`);
