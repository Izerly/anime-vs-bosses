import assert from "node:assert/strict";
import test from "node:test";
import { ParticleSystem, PARTICLE_PRESETS, type ParticlePreset, type ParticlePresetId } from "../../src/game/ParticleSystem";

function makeRng(seed = 12345): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface FakeCtx {
  globalAlpha: number;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  calls: string[];
  colors: string[];
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(r: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  fill(): void;
}

function makeFakeCtx(): FakeCtx {
  const calls: string[] = [];
  const colors: string[] = [];
  let alpha = 1;
  const stack: number[] = [];
  return {
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(v: number) {
      alpha = v;
    },
    set fillStyle(v: string) {
      colors.push(v);
    },
    get fillStyle() {
      return "";
    },
    set strokeStyle(v: string) {
      colors.push(v);
    },
    get strokeStyle() {
      return "";
    },
    lineWidth: 1,
    calls,
    colors,
    save() {
      stack.push(alpha);
      calls.push("save");
    },
    restore() {
      alpha = stack.pop() ?? 1;
      calls.push("restore");
    },
    translate() {},
    rotate() {},
    fillRect() {
      calls.push("fillRect");
    },
    beginPath() {},
    arc() {
      calls.push("arc");
    },
    ellipse() {
      calls.push("ellipse");
    },
    moveTo() {},
    lineTo() {},
    stroke() {
      calls.push("stroke");
    },
    fill() {
      calls.push("fill");
    },
  };
}

test("ParticleSystem: capacity defaults to MAX_PARTICLES and starts empty", () => {
  const ps = new ParticleSystem();
  assert.equal(ps.capacity, 280);
  assert.equal(ps.count, 0);
});

test("ParticleSystem: every preset emits within its declared count range", () => {
  const ids = Object.keys(PARTICLE_PRESETS) as ParticlePresetId[];
  for (const id of ids) {
    const preset = PARTICLE_PRESETS[id];
    const ps = new ParticleSystem(1000, makeRng(7));
    const n = ps.emit(id, 100, 200);
    assert.equal(n, ps.count, `${id} count`);
    assert.ok(n >= preset.count[0] && n <= preset.count[1], `${id} emitted ${n} not in [${preset.count}]`);
    assert.equal(PARTICLE_PRESETS[id].colors.length > 0, true);
  }
});

test("ParticleSystem: countScale=0 emits nothing", () => {
  const ps = new ParticleSystem(100, makeRng(1));
  assert.equal(ps.emit("explosion_wave", 0, 0, 0), 0);
  assert.equal(ps.count, 0);
});

test("ParticleSystem: update integrates gravity and removes dead particles", () => {
  const ps = new ParticleSystem(10, makeRng(2));
  const preset: ParticlePreset = {
    kind: "square",
    count: [1, 1],
    vx: [100, 100],
    vy: [-50, -50],
    gravity: 200,
    size: [4, 4],
    life: [1, 1],
    colors: ["#ffffff"],
  };
  ps.emitCustom(preset, 0, 0, 1);
  assert.equal(ps.count, 1);
  ps.update(0.5);
  assert.equal(ps.count, 1);
  ps.update(0.6);
  assert.equal(ps.count, 0);
});

test("ParticleSystem: overflow never exceeds capacity and evicts the oldest particle", () => {
  const ps = new ParticleSystem(3, makeRng(3));
  const one = (color: string): ParticlePreset => ({
    kind: "square",
    count: [1, 1],
    vx: [0, 0],
    vy: [0, 0],
    gravity: 0,
    size: [4, 4],
    life: [10, 10],
    colors: [color],
  });
  ps.emitCustom(one("#111111"), 0, 0, 1);
  ps.emitCustom(one("#222222"), 0, 0, 1);
  ps.emitCustom(one("#333333"), 0, 0, 1);
  assert.equal(ps.count, 3);
  ps.emitCustom(one("#444444"), 0, 0, 1);
  assert.equal(ps.count, 3);
  assert.equal(ps.capacity, 3);

  const ctx = makeFakeCtx();
  ps.draw(ctx as unknown as CanvasRenderingContext2D);
  assert.deepEqual([...ctx.colors].sort(), ["#222222", "#333333", "#444444"]);
});

test("ParticleSystem: emit respects MAX 280 with bursts of explosion_wave", () => {
  const ps = new ParticleSystem(280, makeRng(9));
  for (let i = 0; i < 20; i++) ps.emit("explosion_wave", 500, 500);
  assert.equal(ps.count, 280);
  assert.ok(ps.count <= ps.capacity);
});

test("ParticleSystem: draw uses per-kind primitives and balances save/restore", () => {
  const ctx = makeFakeCtx();
  const ps = new ParticleSystem(500, makeRng(21));
  ps.emit("pea_splat", 10, 10);
  ps.emit("snow_shatter", 10, 10);
  ps.emit("melon_chunks", 10, 10);
  ps.emit("sushki_crumbs", 10, 10);
  ps.emit("plant_bite", 10, 10);
  ps.emit("water_splash", 10, 10);
  ps.emit("ash_flakes", 10, 10);
  const total = ps.count;
  ps.draw(ctx as unknown as CanvasRenderingContext2D);
  assert.equal(ctx.calls.filter((c) => c === "save").length, total);
  assert.equal(ctx.calls.filter((c) => c === "restore").length, total);
  assert.equal(ctx.calls.includes("fillRect"), true);
  assert.equal(ctx.calls.includes("stroke"), true);
  assert.equal(ctx.calls.includes("ellipse"), true);
  assert.equal(ctx.globalAlpha, 1);
});
