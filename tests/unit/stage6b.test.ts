import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { SURVIVAL_STAGE_WAVES, parseSurvival, stageBoundaryWave } from "../../src/game/SurvivalSave";

const root = process.cwd();
const engineSrc = fs.readFileSync(path.join(root, "src", "game", "GameEngine.ts"), "utf8");
const chooserSrc = fs.readFileSync(path.join(root, "src", "game", "SeedChooser.ts"), "utf8");
const mainSrc = fs.readFileSync(path.join(root, "src", "main.ts"), "utf8");

test("stage6b 6.3: SurvivalSave parse — валидный сейв и отбраковка чужих/битых данных", () => {
  assert.equal(SURVIVAL_STAGE_WAVES, 10);
  assert.equal(stageBoundaryWave(0), 10);
  assert.equal(stageBoundaryWave(7), 80);

  const valid = {
    v: 1,
    loc: "pool",
    sun: 325,
    stage: 2,
    flags: 4,
    nextWave: 20,
    time: 420.5,
    deck: ["sunflower", "melon_pult"],
    mowers: [true, false, true, true, true, true],
    cells: [
      { r: 1, c: 2, plantId: "sunflower", hp: 250, armor: 0, armorMax: 0, pot: false, potHp: 0, lily: false, lilyHp: 0, grave: false, craterT: 0 },
      { r: 2, c: 3, plantId: null, hp: 0, armor: 400, armorMax: 800, pot: true, potHp: 300, lily: true, lilyHp: 280, grave: false, craterT: 12.5 },
      { r: 99, c: 1, plantId: "hack", hp: 1 },
    ],
  };
  const p = parseSurvival(valid, "pool");
  assert.ok(p, "valid save parsed");
  assert.equal(p!.sun, 325);
  assert.equal(p!.stage, 2);
  assert.equal(p!.nextWave, 20);
  assert.equal(p!.cells.length, 2, "out-of-range cell dropped");
  assert.equal(p!.cells[1].armorMax, 800);
  assert.equal(p!.cells[1].lilyHp, 280);
  assert.equal(p!.cells[1].craterT, 12.5);

  assert.equal(parseSurvival(valid, "yard"), null, "loc mismatch rejected");
  assert.equal(parseSurvival({ ...valid, v: 2 }, "pool"), null, "version mismatch rejected");
  assert.equal(parseSurvival(null, "pool"), null);
  assert.equal(parseSurvival("nope", "pool"), null);
});

test("stage6b 6.3: монеты — дроп с зомби, счётчик и сохранение в прогрессе", () => {
  assert.equal(engineSrc.includes("private maybeDropCoin("), true, "zombie coin drop helper exists");
  assert.equal(engineSrc.includes("this.maybeDropCoin(z);"), true, "drop hooked on zombie death");
  assert.equal(engineSrc.includes("private spawnCoin("), true, "coin orb spawner exists");
  assert.equal(engineSrc.includes("private persistCoins("), true, "coins persisted to progress");
  assert.equal(engineSrc.includes("this.coins += s.value;"), true, "coin collect increments counter");
  assert.equal(engineSrc.includes("private drawCoin("), true, "coin is drawn procedurally");
});

test("stage6b 6.3: пауза, горячие клавиши, тултипы и выживание подключены", () => {
  assert.equal(engineSrc.includes("public handleKey("), true, "GameEngine.handleKey exists");
  for (const marker of ['k === " "', 'k === "Escape"', 'k >= "1" && k <= "9"', 'k === "s" || k === "ы"']) {
    assert.equal(engineSrc.includes(marker), true, `hotkey branch ${marker}`);
  }
  assert.equal(engineSrc.includes("private drawPauseOverlay("), true, "pause overlay drawn");
  assert.equal(engineSrc.includes("private drawCardTooltip("), true, "card tooltip drawn");
  assert.equal(engineSrc.includes("private checkSurvivalStage("), true, "survival stage boundary check");
  assert.equal(engineSrc.includes("private restoreSurvival("), true, "survival layout restore");
  assert.equal(engineSrc.includes("private saveSurvivalCheckpoint("), true, "survival checkpoint save");
  assert.equal(engineSrc.includes("onContinueSurvival"), true, "continue callback wired");
  assert.equal(mainSrc.includes("game.handleKey("), true, "main.ts routes hotkeys to GameEngine");
  assert.equal(mainSrc.includes("onContinueSurvival"), true, "main.ts provides continue callback");
  assert.equal(chooserSrc.includes("Повторить колоду"), true, "SeedChooser has repeat-deck button");
  assert.equal(chooserSrc.includes("avb_last_deck_v1"), true, "last deck persisted");
});
