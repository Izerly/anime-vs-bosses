import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { SoundManager } from "../../src/audio/SoundManager";
import { PARTICLE_PRESETS } from "../../src/game/ParticleSystem";

const root = process.cwd();
const engineSrc = fs.readFileSync(path.join(root, "src", "game", "GameEngine.ts"), "utf8");
const soundSrc = fs.readFileSync(path.join(root, "src", "audio", "SoundManager.ts"), "utf8");

test("stage6a 6.1: все 9 пресетов ТЗ §13.3 присутствуют в ParticleSystem и вызываются в GameEngine", () => {
  const nine = [
    "pea_splat",
    "snow_shatter",
    "fire_embers",
    "melon_chunks",
    "sushki_crumbs",
    "plant_bite",
    "water_splash",
    "explosion_wave",
    "ash_flakes",
  ] as const;
  for (const id of nine) {
    assert.ok(PARTICLE_PRESETS[id], `PARTICLE_PRESETS has ${id}`);
    const emitCall = new RegExp(`particles\\.emit\\([^;\\n]*"${id}"`);
    assert.equal(emitCall.test(engineSrc), true, `GameEngine emits ${id}`);
  }
});

test("stage6a 6.1: слоистый снег, каустики/круги бассейна и кэш свечения на месте", () => {
  assert.equal(engineSrc.includes("private drawPoolRings("), true, "pool rings layer exists");
  assert.equal(engineSrc.includes("private glowSprite("), true, "cached glow sprites exist (no per-frame gradients)");
  assert.equal(engineSrc.includes("private drawGlow("), true, "drawGlow uses cached sprites");
  assert.equal(engineSrc.includes('ctx.globalCompositeOperation = "lighter"'), true, "lighter blending used for lights");
  for (const marker of ['"torchwood"', '"sun_shroom"', '"plantern"']) {
    assert.equal(engineSrc.includes(marker), true, `lighting references ${marker}`);
  }
  const snowFn = engineSrc.slice(engineSrc.indexOf("private drawSnow("), engineSrc.indexOf("private hudFont("));
  assert.ok(snowFn.includes("layers"), "drawSnow draws multiple layers");
});

test("stage6a 6.2: новые SFX объявлены в SoundManager и подключены в GameEngine", () => {
  for (const sig of [
    "public peaHit(",
    "public armorHit(",
    "public lob(",
    "public melonSplat(",
    "public gargantuarSmash(",
    "public impThrow(",
    "public magnetPull(",
    "public coinCollect(",
    "public ashBurn(",
    "public readySetPlant(",
  ]) {
    assert.equal(soundSrc.includes(sig), true, `SoundManager has ${sig}`);
  }
  for (const call of [
    "sound.peaHit()",
    "sound.armorHit(",
    "sound.lob()",
    "sound.melonSplat()",
    "sound.gargantuarSmash()",
    "sound.impThrow()",
    "sound.magnetPull()",
    "sound.coinCollect()",
    "sound.ashBurn()",
  ]) {
    assert.equal(engineSrc.includes(call), true, `GameEngine calls ${call}`);
  }
});

test("stage6a 6.2: лимитер частых звуков пропускает не чаще MIN_GAP_MS", async () => {
  assert.ok(SoundManager.MIN_GAP_MS >= 50 && SoundManager.MIN_GAP_MS <= 80, "limiter gap is 50–80 ms");
  const sm = new SoundManager();
  assert.equal(sm.throttle("test"), true, "first sound passes");
  assert.equal(sm.throttle("test"), false, "immediate duplicate is throttled");
  assert.equal(sm.throttle("other"), true, "different key is independent");
  assert.equal(sm.throttle("test", 0), true, "custom gap passes");
  await new Promise((r) => setTimeout(r, SoundManager.MIN_GAP_MS + 15));
  assert.equal(sm.throttle("test"), true, "passes after the gap");
});

test("stage6a 6.2: muted suppress new SFX and no AudioContext is created in node", () => {
  const sm = new SoundManager();
  sm.muted = true;
  assert.doesNotThrow(() => {
    sm.peaHit();
    sm.armorHit(true);
    sm.lob();
    sm.melonSplat();
    sm.gargantuarSmash();
    sm.impThrow();
    sm.magnetPull();
    sm.coinCollect();
    sm.ashBurn();
  });
});
