import assert from "node:assert/strict";
import test from "node:test";
import {
  PLANT_ANIM,
  PULT_ARM_BY_ID,
  PULT_PAYLOAD_BY_ID,
  catapultArmAngle,
  computePlantPose,
  isPult,
  torchwoodConvert,
  type PlantPoseInput,
} from "../../src/game/plantAnim";
import {
  FIRE_SPLASH_RATIO,
  LOB_ARC_BASE,
  LOB_ARC_PER_PX,
  LOB_TIME_BASE,
  LOB_TIME_MAX,
  LOB_TIME_MIN,
  MELON_SPLASH_RATIO,
  SUN_COLLECT_TARGET_X,
  SUN_COLLECT_TARGET_Y,
  lobArcHeight,
  lobFlightTime,
  lobSample,
  skySunInterval,
  solveLob,
  splashDamage,
  splashHits,
  stepSunDrop,
  sunCollectPos,
  sunLifeAlpha,
  sunflowerJump,
  velocityAngle,
} from "../../src/game/ballistics";
import { ParticleSystem } from "../../src/game/ParticleSystem";
import { RigRenderer, type RigSpriteProvider } from "../../src/game/RigRenderer";

function poseArgs(over: Partial<PlantPoseInput> = {}): PlantPoseInput {
  return {
    id: "sunflower",
    kind: "sun",
    phase: 0,
    age: 10,
    time: 0,
    t: 5,
    state: "idle",
    stateT: 0,
    recoil: 0,
    muzzle: 0,
    hasTarget: false,
    hidden: false,
    scare: 0,
    sleeping: false,
    chewing: false,
    chewFrac: 0,
    glow: 0,
    fuse: 0,
    armed: false,
    mineProgress: 0,
    ...over,
  };
}

// --- 4.1 / plantAnim ---

test("stage4 plantAnim: catapult sprite maps cover all four pults", () => {
  assert.deepEqual(Object.keys(PULT_ARM_BY_ID).sort(), ["cabbage_pult", "kernel_pult", "melon_pult", "winter_melon"]);
  assert.equal(PULT_ARM_BY_ID.cabbage_pult, "cabbage_arm");
  assert.equal(PULT_ARM_BY_ID.kernel_pult, "kernel_arm");
  assert.equal(PULT_ARM_BY_ID.melon_pult, "melon_arm");
  assert.equal(PULT_ARM_BY_ID.winter_melon, "winter_arm");
  assert.equal(PULT_PAYLOAD_BY_ID.cabbage_pult, "cabbage");
  assert.equal(PULT_PAYLOAD_BY_ID.kernel_pult, "kernel");
  assert.equal(PULT_PAYLOAD_BY_ID.melon_pult, "melon");
  assert.equal(PULT_PAYLOAD_BY_ID.winter_melon, "winter_melon_proj");
  assert.equal(isPult("cabbage_pult"), true);
  assert.equal(isPult("peashooter"), false);
});

test("stage4 plantAnim: catapultArmAngle is the single source for RigRenderer", () => {
  const provider: RigSpriteProvider = {
    get: () => undefined,
    drawUnitAnchored: () => false,
    drawCentered: () => false,
  };
  const rig = new RigRenderer(provider);
  const cases: [("idle" | "windup" | "throw"), number][] = [
    ["idle", 0],
    ["windup", 0.5],
    ["windup", 1],
    ["throw", 0],
    ["throw", 0.125],
    ["throw", 0.3],
    ["throw", 1],
  ];
  for (const [phase, progress] of cases) {
    const a = catapultArmAngle(phase, progress, 1.234, 0.7);
    const b = rig.getCatapultArmAngle({ phase, progress, payloadSprite: "cabbage" }, 1.234, 0.7);
    assert.equal(a, b, `${phase}@${progress}`);
  }
  // idle: sin(t*2.4 + phase) * 0.04 (ТЗ §13.2)
  const t = Math.PI / (2 * 2.4);
  assert.ok(Math.abs(catapultArmAngle("idle", 0, t, 0) - 0.04) < 1e-12);
  // windup → −0.78 rad, throw → +0.62 rad, пружина к 0
  assert.ok(Math.abs(catapultArmAngle("windup", 1, 0, 0) - -0.78) < 1e-12);
  assert.ok(Math.abs(catapultArmAngle("throw", 0.25, 0, 0) - 0.62) < 1e-12);
  assert.equal(catapultArmAngle("throw", 1, 0, 0), 0);
});

test("stage4 computePlantPose: pult idle → windup 0.24 s → throw 0.07 s + spring 0.28 s", () => {
  // нет цели — замаха нет
  const noTarget = computePlantPose(poseArgs({ id: "cabbage_pult", kind: "lobbed", t: 0.12, hasTarget: false }));
  assert.equal(noTarget.armPhase, "idle");
  assert.equal(noTarget.showPayload, true);

  // t <= 0.24 при наличии цели — windup, готовый снаряд виден в ложке
  const windup = computePlantPose(poseArgs({ id: "cabbage_pult", kind: "lobbed", t: 0.12, hasTarget: true }));
  assert.equal(windup.armPhase, "windup");
  assert.ok(Math.abs(windup.armProgress - 0.5) < 1e-12);
  assert.ok(Math.abs(windup.armAngle - -0.195) < 1e-12);
  assert.ok(windup.crouch > 0);
  assert.equal(windup.showPayload, true);

  // throw: релиз на 0.07 с из общего окна 0.28 с; в полёте ложка пуста
  const throwing = computePlantPose(
    poseArgs({ id: "melon_pult", kind: "lobbed", state: "throw", stateT: PLANT_ANIM.catapultThrowTotalSec - 0.07 })
  );
  assert.equal(throwing.armPhase, "throw");
  assert.ok(Math.abs(throwing.armProgress - 0.25) < 1e-12);
  assert.ok(Math.abs(throwing.armAngle - 0.62) < 1e-12);
  assert.equal(throwing.showPayload, false);
});

test("stage4 computePlantPose: shooter windup 0.12 s only with a target, recoil and muzzle flash", () => {
  const idle = computePlantPose(poseArgs({ id: "peashooter", kind: "shooter", t: 0.06, hasTarget: false }));
  assert.ok(Math.abs(idle.sx - 1) < 1e-12);
  const windup = computePlantPose(poseArgs({ id: "peashooter", kind: "shooter", t: 0.06, hasTarget: true }));
  assert.ok(windup.sx > 1 && windup.sy < 1, "windup compresses the shooter");
  const recoil = computePlantPose(poseArgs({ id: "peashooter", kind: "shooter", t: 1, recoil: 1, muzzle: 1 }));
  assert.ok(recoil.sx < 1 && recoil.sy > 1, "recoil stretches back");
  assert.equal(recoil.muzzle, 1);
});

test("stage4 computePlantPose: land pop, scaredy crouch, sunflower glow, squash jump, fuse, mine", () => {
  const land = computePlantPose(poseArgs({ age: 0 }));
  assert.ok(Math.abs(land.sy - 0.7) < 1e-12, `land pop sy=${land.sy}`);
  assert.ok(land.sx > 1);

  const scared = computePlantPose(poseArgs({ id: "scaredy_shroom", kind: "shooter", scare: 1 }));
  assert.equal(scared.y, 16);
  assert.ok(scared.sy < 0.6);

  const glowing = computePlantPose(poseArgs({ id: "sunflower", kind: "sun", glow: 1 }));
  assert.equal(glowing.glow, 1);
  assert.ok(glowing.sy > 1);

  const windup = computePlantPose(poseArgs({ id: "squash", kind: "squash", state: "squash_windup", stateT: 0 }));
  assert.ok(windup.rot < 0);
  const jump = computePlantPose(poseArgs({ id: "squash", kind: "squash", state: "jump", stateT: 0.225 }));
  assert.ok(Math.abs(jump.jumpLift - 115) < 1e-9, `jumpLift=${jump.jumpLift}`);
  assert.ok(Math.abs(jump.y - -115) < 1e-9);

  const fuse = computePlantPose(poseArgs({ id: "cherry_bomb", kind: "instant", fuse: 1 }));
  assert.ok(fuse.sx > 1 && fuse.sy > 1);

  const mine = computePlantPose(poseArgs({ id: "potato_mine", kind: "mine", armed: false, mineProgress: 0 }));
  assert.ok(mine.beacon > 0, "beacon blinks before arming");
  const armed = computePlantPose(poseArgs({ id: "potato_mine", kind: "mine", armed: true, popT: PLANT_ANIM.minePopSec }));
  assert.ok(armed.y < 0, "mine pops out of the ground");
});

test("stage4 computePlantPose: blover spin, garlic grimace, grave_buster shake, meme_dog chewing", () => {
  const blover = computePlantPose(poseArgs({ id: "blover", kind: "blover", spinT: PLANT_ANIM.bloverSpinSec / 2 }));
  assert.ok(blover.y < 0);
  const garlic = computePlantPose(poseArgs({ id: "garlic", kind: "garlic", grimaceT: PLANT_ANIM.garlicGrimaceSec }));
  assert.ok(garlic.sx < 1);
  const grave = computePlantPose(poseArgs({ id: "grave_buster", kind: "instant", graveT: 1, time: 0.1 }));
  assert.ok(Math.abs(grave.x) > 0.1);
  const chewing = computePlantPose(poseArgs({ id: "meme_dog", kind: "chomper", chewing: true, time: Math.PI / 14 }));
  assert.notEqual(chewing.sy, 1);
});

// --- 4.5 torchwood ---

test("stage4 torchwood: pea → fire ×2, snow → plain pea, fire stays fire", () => {
  const pea = torchwoodConvert("pea", 20);
  assert.deepEqual(pea, { kind: "fire", dmg: 40, changed: true });
  const snow = torchwoodConvert("snow", 20);
  assert.deepEqual(snow, { kind: "pea", dmg: 20, changed: true });
  const fire = torchwoodConvert("fire", 40);
  assert.equal(fire.kind, "fire");
  assert.equal(fire.dmg, 40);
  assert.equal(fire.changed, false);
});

// --- 4.6 ballistics ---

test("stage4 ballistics: lob flight time clamp(0.55 + |dx|/880, 0.58, 1.35) and arc height", () => {
  assert.ok(Math.abs(lobFlightTime(0, 0) - LOB_TIME_MIN) < 1e-12);
  assert.ok(Math.abs(lobFlightTime(100, 300) - (LOB_TIME_BASE + 200 / 880)) < 1e-12);
  assert.equal(lobFlightTime(0, 5000), LOB_TIME_MAX);
  assert.equal(lobArcHeight(100, 100), LOB_ARC_BASE);
  assert.ok(Math.abs(lobArcHeight(100, 300) - (LOB_ARC_BASE + 200 * LOB_ARC_PER_PX)) < 1e-12);
});

test("stage4 ballistics: solveLob hits start, end and apex height; lobSample scales at apex", () => {
  const p = solveLob(200, 500, 900, 420);
  const start = lobSample(p, 0);
  const end = lobSample(p, p.tFlight);
  const mid = lobSample(p, p.tFlight / 2);
  assert.ok(Math.abs(start.x - 200) < 1e-9 && Math.abs(start.y - 500) < 1e-9);
  assert.ok(Math.abs(end.x - 900) < 1e-9 && Math.abs(end.y - 420) < 1e-9);
  assert.ok(Math.abs(mid.height - p.arcH) < 1e-6, `apex height ${mid.height} vs ${p.arcH}`);
  assert.ok(mid.scale > start.scale && mid.scale <= 1.25 + 1e-12);
  assert.ok(Math.abs(mid.u - 0.5) < 1e-12);

  // упреждение меняет цель, но баллистика всё равно приходит точно в неё
  const lead = solveLob(200, 500, 700, 420);
  const leadEnd = lobSample(lead, lead.tFlight);
  assert.ok(Math.abs(leadEnd.x - 700) < 1e-9 && Math.abs(leadEnd.y - 420) < 1e-9);

  assert.ok(Math.abs(velocityAngle(0, 1) - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(Math.abs(velocityAngle(-1, 0)) - Math.PI) < 1e-12);
});

test("stage4 ballistics: splash 3×3 — watermelon 50 %, fire pea 35 %", () => {
  assert.equal(MELON_SPLASH_RATIO, 0.5);
  assert.equal(FIRE_SPLASH_RATIO, 0.35);
  assert.equal(splashHits(2, 4, 2, 4), true);
  assert.equal(splashHits(2, 4, 1, 3), true);
  assert.equal(splashHits(2, 4, 3, 5), true);
  assert.equal(splashHits(2, 4, 0, 4), false);
  assert.equal(splashHits(2, 4, 2, 6), false);
  assert.equal(splashDamage(80, MELON_SPLASH_RATIO), 40);
  assert.ok(Math.abs(splashDamage(40, FIRE_SPLASH_RATIO) - 14) < 1e-12);
});

// --- 4.4 sun ---

test("stage4 sun: sunflower jump, bounce, blink, collect arc and sky interval", () => {
  const left = sunflowerJump(0.1, 0.5);
  const right = sunflowerJump(0.9, 0.5);
  assert.equal(left.vx, -40);
  assert.equal(right.vx, 40);
  assert.equal(left.vy, -180);
  assert.equal(left.g, 480);

  // Парабола: до отскока y не опускается ниже земли, отскок один раз и слабее
  let s = { x: 0, y: 0, vx: 40, vy: -180, bounced: false };
  const targetY = 100;
  let minY = 0;
  let sawBounce = false;
  for (let i = 0; i < 2000 && !s.bounced; i++) {
    s = stepSunDrop(1 / 240, s, targetY);
    minY = Math.min(minY, s.y);
  }
  sawBounce = s.bounced;
  assert.equal(sawBounce, true);
  assert.equal(s.y, targetY);
  assert.ok(s.vy < 0, `bounce vy=${s.vy}`);
  assert.equal(s.vx, 20);
  assert.ok(minY < -20, "sun jumps up before landing");
  // после отскока шаг не двигает солнце (оно ложится в idle)
  const settled = stepSunDrop(1 / 60, s, targetY);
  assert.equal(settled, s);

  // Мигание за 2.2 с до исчезновения
  assert.equal(sunLifeAlpha(5, 0), 1);
  assert.equal(sunLifeAlpha(2.21, 0), 1);
  const blink = sunLifeAlpha(2.0, 0.13);
  assert.ok(blink >= 0.45 && blink <= 1);

  // Сбор: дуга к банку (80, 56) за 0.42 с, масштаб 1 → 0.48
  const c0 = sunCollectPos(500, 300, 0);
  assert.deepEqual(c0, { x: 500, y: 300, scale: 1 });
  const c1 = sunCollectPos(500, 300, 1);
  assert.ok(Math.abs(c1.x - SUN_COLLECT_TARGET_X) < 1e-9 && Math.abs(c1.y - SUN_COLLECT_TARGET_Y) < 1e-9);
  assert.ok(Math.abs(c1.scale - 0.48) < 1e-12);
  const cm = sunCollectPos(500, 300, 0.5);
  assert.ok(cm.y < (300 + SUN_COLLECT_TARGET_Y) / 2, "flight arcs above the straight line");

  // Небесное солнце: min(9.5, 4.25 + 0.1·n)
  assert.equal(skySunInterval(0), 4.25);
  assert.ok(Math.abs(skySunInterval(10) - 5.25) < 1e-12);
  assert.equal(skySunInterval(100), 9.5);
  assert.equal(skySunInterval(-5), 4.25);
});

// --- 4.8 particles ---

test("stage4 ParticleSystem: emitGlyph emits exactly one glyph particle and draws text", () => {
  const ps = new ParticleSystem(16);
  assert.equal(ps.emitGlyph("Z", 10, 20, 18), 1);
  assert.equal(ps.count, 1);
  const calls: string[] = [];
  let alpha = 1;
  const ctx = {
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(v: number) {
      alpha = v;
    },
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    fillRect() {},
    beginPath() {},
    arc() {},
    ellipse() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    fillText(text: string) {
      calls.push(text);
    },
  };
  ps.draw(ctx as unknown as CanvasRenderingContext2D);
  assert.deepEqual(calls, ["Z"]);
});
