import assert from "node:assert/strict";
import test from "node:test";
import { RigRenderer, armorStage, type RigLayer, type RigSpriteProvider } from "../../src/game/RigRenderer";
import type { BoneKeyframe } from "../../src/game/motion";

interface DrawnSprite {
  via: "centered" | "anchored";
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function makeProvider(ids: string[]): { provider: RigSpriteProvider; drawn: DrawnSprite[] } {
  const set = new Set(ids);
  const drawn: DrawnSprite[] = [];
  const provider: RigSpriteProvider = {
    get: (id: string) => (set.has(id) ? ({} as HTMLImageElement) : undefined),
    drawUnitAnchored: (_ctx, id, footX, footY, drawW, drawH) => {
      if (!set.has(id)) return false;
      drawn.push({ via: "anchored", id, x: footX, y: footY, w: drawW, h: drawH });
      return true;
    },
    drawCentered: (_ctx, id, cx, cy, w, h) => {
      if (!set.has(id)) return false;
      drawn.push({ via: "centered", id, x: cx, y: cy, w, h });
      return true;
    },
  };
  return { provider, drawn };
}

interface FakeCtx {
  globalAlpha: number;
  stack: string[];
  transforms: string[];
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(r: number): void;
  scale(x: number, y: number): void;
}

function makeCtx(): FakeCtx {
  const stack: string[] = [];
  const transforms: string[] = [];
  let alpha = 1;
  const alphaStack: number[] = [];
  return {
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(v: number) {
      alpha = v;
    },
    stack,
    transforms,
    save() {
      alphaStack.push(alpha);
    },
    restore() {
      alpha = alphaStack.pop() ?? 1;
    },
    translate(x: number, y: number) {
      transforms.push(`translate:${x.toFixed(2)},${y.toFixed(2)}`);
    },
    rotate(r: number) {
      transforms.push(`rotate:${r.toFixed(3)}`);
    },
    scale(x: number, y: number) {
      transforms.push(`scale:${x.toFixed(3)},${y.toFixed(3)}`);
    },
  };
}

const asCtx = (c: FakeCtx): CanvasRenderingContext2D => c as unknown as CanvasRenderingContext2D;

test("armorStage thresholds: >66% intact, 33..66% _d1, <33% _d2", () => {
  assert.equal(armorStage(4000, 4000), "");
  assert.equal(armorStage(2680, 4000), ""); // ровно 67% — ещё целая
  assert.equal(armorStage(2679, 4000), "_d1");
  assert.equal(armorStage(1360, 4000), "_d1"); // ровно 34%
  assert.equal(armorStage(1359, 4000), "_d2");
  assert.equal(armorStage(0, 4000), "_d2");
  assert.equal(armorStage(5, 0), "");
});

test("catapult arm angle: idle sway, windup -0.78, throw +0.62 then spring to 0", () => {
  const { provider } = makeProvider([]);
  const rig = new RigRenderer(provider);

  const idle = rig.getCatapultArmAngle({ phase: "idle", progress: 0, payloadSprite: "cabbage" }, Math.PI / (2 * 2.4), 0);
  assert.ok(Math.abs(idle - 0.04) < 1e-9);
  assert.equal(rig.getCatapultArmAngle({ phase: "idle", progress: 0, payloadSprite: "cabbage" }, 0, 0), 0);

  const windup = (p: number) => rig.getCatapultArmAngle({ phase: "windup", progress: p, payloadSprite: "cabbage" }, 0, 0);
  assert.equal(windup(0), 0);
  assert.ok(Math.abs(windup(0.5) - -0.195) < 1e-12);
  assert.ok(Math.abs(windup(1) - -0.78) < 1e-12);

  const thr = (p: number) => rig.getCatapultArmAngle({ phase: "throw", progress: p, payloadSprite: "cabbage" }, 0, 0);
  assert.ok(Math.abs(thr(0) - -0.78) < 1e-12);
  assert.ok(Math.abs(thr(0.125) - 0.27) < 1e-12); // -0.78 + 1.4 * 0.75
  assert.ok(Math.abs(thr(0.25) - 0.62) < 1e-12);
  assert.equal(thr(1), 0);
  assert.ok(Math.abs(thr(0.5)) < 1e-9); // cos(0.5π) = 0
});

test("drawCatapultPlant: arm + payload in idle, no payload in throw, body always", () => {
  const { provider, drawn } = makeProvider(["cabbage_pult", "cabbage_arm", "cabbage"]);
  const rig = new RigRenderer(provider);
  const ctx = makeCtx();

  rig.drawCatapultPlant(asCtx(ctx), "cabbage_pult", "cabbage_arm", { phase: "idle", progress: 0, payloadSprite: "cabbage" }, 500, 600, 118, 0, 1);
  assert.deepEqual(drawn.map((d) => d.id), ["cabbage_arm", "cabbage", "cabbage_pult"]);
  assert.equal(drawn[2].via, "anchored");
  assert.equal(ctx.globalAlpha, 1);

  drawn.length = 0;
  rig.drawCatapultPlant(asCtx(ctx), "cabbage_pult", "cabbage_arm", { phase: "throw", progress: 0.1, payloadSprite: "cabbage" }, 500, 600, 118, 0, 1);
  assert.deepEqual(drawn.map((d) => d.id), ["cabbage_arm", "cabbage_pult"]);
});

test("drawCatapultPlant: falls back to body-only when arm sprite is missing", () => {
  const { provider, drawn } = makeProvider(["cabbage_pult"]);
  const rig = new RigRenderer(provider);
  const ctx = makeCtx();
  rig.drawCatapultPlant(asCtx(ctx), "cabbage_pult", "cabbage_arm", { phase: "idle", progress: 0, payloadSprite: "cabbage" }, 500, 600, 118, 0, 1);
  assert.deepEqual(drawn.map((d) => d.id), ["cabbage_pult"]);
});

test("drawPumpkinLayer: front fallback draws translucent pumpkin and restores alpha", () => {
  const { provider, drawn } = makeProvider(["pumpkin"]);
  const rig = new RigRenderer(provider);
  const ctx = makeCtx();
  const ok = rig.drawPumpkinLayer(asCtx(ctx), "front", 4000, 4000, 300, 400, 120);
  assert.equal(ok, true);
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].id, "pumpkin");
  assert.equal(drawn[0].x, 300);
  assert.equal(drawn[0].y, 406);
  assert.ok(Math.abs(ctx.globalAlpha - 1) < 1e-12);

  // задняя стенка без слоёв не рисуется
  drawn.length = 0;
  assert.equal(rig.drawPumpkinLayer(asCtx(ctx), "back", 4000, 4000, 300, 400, 120), false);
  assert.equal(drawn.length, 0);
});

test("drawPumpkinLayer: uses split sprites and damage stages when they exist", () => {
  const { provider, drawn } = makeProvider([
    "pumpkin_back",
    "pumpkin_front",
    "pumpkin_front_d1",
    "pumpkin_back_d2",
  ]);
  const rig = new RigRenderer(provider);
  const ctx = makeCtx();

  assert.equal(rig.drawPumpkinLayer(asCtx(ctx), "back", 4000, 4000, 100, 200, 120), true);
  assert.equal(rig.drawPumpkinLayer(asCtx(ctx), "front", 4000, 4000, 100, 200, 120), true);
  assert.equal(rig.drawPumpkinLayer(asCtx(ctx), "front", 2000, 4000, 100, 200, 120), true);
  assert.equal(rig.drawPumpkinLayer(asCtx(ctx), "back", 500, 4000, 100, 200, 120), true);
  assert.equal(rig.drawPumpkinLayer(asCtx(ctx), "front", 500, 4000, 100, 200, 120), false); // нет _d2 для front
  assert.deepEqual(drawn.map((d) => d.id), ["pumpkin_back", "pumpkin_front", "pumpkin_front_d1", "pumpkin_back_d2"]);
  assert.ok(Math.abs(drawn[0].w - 120 * 1.08) < 1e-9);
  assert.ok(Math.abs(drawn[0].h - 120 * 1.04) < 1e-9);
});

test("drawRig: applies keyframes, pivots, alpha and skips missing/invisible layers", () => {
  const { provider, drawn } = makeProvider(["body", "arm"]);
  const rig = new RigRenderer(provider);
  const ctx = makeCtx();
  const keys: BoneKeyframe[] = [
    { t: 0, x: 10, y: -20, rot: 0.5, sx: 2, sy: 0.5 },
    { t: 1, x: 10, y: -20, rot: 0.5, sx: 2, sy: 0.5 },
  ];
  const layers: RigLayer[] = [
    { spriteId: "body", pivotX: 0.25, pivotY: 0.75, drawW: 200, drawH: 100, keys, alpha: 0.5 },
    { spriteId: "missing", pivotX: 0.5, pivotY: 0.5, drawW: 100, drawH: 100, keys },
    { spriteId: "arm", pivotX: 0.5, pivotY: 0.5, drawW: 100, drawH: 100, keys, visible: false },
  ];

  const n = rig.drawRig(asCtx(ctx), layers, 400, 500, 0.3, { scale: 1.5, alpha: 0.8 });
  assert.equal(n, 1);
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].id, "body");
  // центр спрайта относительно pivot: ((0.5-0.25)*W, (0.5-0.75)*H)
  assert.equal(drawn[0].x, 50);
  assert.equal(drawn[0].y, -25);
  assert.deepEqual(ctx.transforms, ["translate:415.00,470.00", "rotate:0.500", "scale:3.000,0.750"]);
  assert.ok(Math.abs(ctx.globalAlpha - 1) < 1e-12); // restore вернул исходный alpha=1
});

test("has() reflects provider availability", () => {
  const { provider } = makeProvider(["sun"]);
  const rig = new RigRenderer(provider);
  assert.equal(rig.has("sun"), true);
  assert.equal(rig.has("moon"), false);
});
