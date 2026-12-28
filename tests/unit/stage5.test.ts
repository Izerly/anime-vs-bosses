import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { TIMINGS } from "../../src/config/timings";
import { LEVELS } from "../../src/config/levels";
import { ZOMBIES } from "../../src/config/zombies";
import { RigRenderer, armorStage, type RigSpriteProvider } from "../../src/game/RigRenderer";
import { sampleKeyframes, type BoneKeyframe } from "../../src/game/motion";
import {
  ARMOR_RIG_DELTA_PARTS,
  ASH_CHARRED_SEC,
  ASH_CRUMBLE_SEC,
  ASH_TOTAL_SEC,
  EAT_CONTACT_T,
  EAT_CYCLE_SEC,
  EAT_TRACKS,
  GIANT_WALK_CYCLE_SEC,
  SWIM_CYCLE_SEC,
  WALK_CYCLE_SEC,
  WALK_TRACKS,
  ZOMBIE_RIG_BASES,
  ZOMBIE_RIG_LAYER_IDS,
  ZOMBIE_RIG_ORDER,
  ZOMBIE_RIG_PIVOTS,
  ashPose,
  buildZombieRigLayers,
  clampImpTargetX,
  computeZombiePose,
  crossedEatContact,
  impFlightPos,
  impLaunch,
  isDeadOrDying,
  resolveZombieRig,
  rigLayerSprite,
  sampleBonePose,
  samplePart,
  walkCycleSecFor,
  type ZombiePoseInput,
} from "../../src/game/zombieAnim";
import { computeBoneMatrices, skeletonFor, skinMesh } from "../../src/game/skin2d";

function poseIn(over: Partial<ZombiePoseInput> = {}): ZombiePoseInput {
  return {
    rigBase: "boss_basic",
    state: "walk",
    animT: 0,
    eatPhase: 0,
    stateT: 0,
    stateDur: 0,
    giant: false,
    vehicle: false,
    inWater: false,
    ducky: false,
    ...over,
  };
}

// --- 5.2: строгий гард IsDeadOrDying() ---

test("stage5 isDeadOrDying: dying/mowed/ash are dead, active states are alive", () => {
  for (const s of ["dying", "mowed", "ash"]) assert.equal(isDeadOrDying(s), true, s);
  for (const s of ["walk", "eat", "swim", "dash", "heal", "shake", "tangled", "smash", "imp_throw"]) {
    assert.equal(isDeadOrDying(s), false, s);
  }
});

// --- 5.1: слои рига ---

test("stage5 rig registry: 13 bases × 6 layers, pivots and armor delta layers", () => {
  assert.equal(ZOMBIE_RIG_BASES.length, 13);
  assert.equal(ZOMBIE_RIG_ORDER.length, 6);
  for (const base of ZOMBIE_RIG_BASES) {
    for (const part of ZOMBIE_RIG_ORDER) {
      assert.ok(ZOMBIE_RIG_LAYER_IDS.includes(`${base}_${part}`), `layer ${base}_${part}`);
      const piv = ZOMBIE_RIG_PIVOTS[base][part];
      assert.ok(piv.x > 0 && piv.x < 320 && piv.y > 0 && piv.y < 320, `pivot ${base}_${part}`);
    }
    assert.ok(ZOMBIES[base], `ZOMBIES has ${base}`);
  }
  assert.deepEqual(ARMOR_RIG_DELTA_PARTS.boss_bucket_pot, ["head"]);
  assert.deepEqual(ARMOR_RIG_DELTA_PARTS.boss_tray_shield, ["arm_back"]);
  assert.deepEqual(ARMOR_RIG_DELTA_PARTS.boss_sushki, ["head", "torso"]);
  for (const id of [
    "boss_bucket_pot_d1_head",
    "boss_bucket_pot_d2_head",
    "boss_tray_shield_d1_arm_back",
    "boss_sushki_d1_head",
    "boss_sushki_d2_torso",
  ]) {
    assert.ok(ZOMBIE_RIG_LAYER_IDS.includes(id), `delta layer ${id}`);
  }
  // стадии брони не генерируют лишних слоёв
  assert.equal(ZOMBIE_RIG_LAYER_IDS.includes("boss_bucket_pot_d1_torso"), false);
});

test("stage5 rig layer PNG files exist on disk (320×320)", () => {
  const dir = path.join(process.cwd(), "public", "assets", "sprites", "units");
  for (const id of ZOMBIE_RIG_LAYER_IDS) {
    const p = path.join(dir, `${id}.png`);
    assert.equal(fs.existsSync(p), true, `missing ${id}.png`);
    const b = fs.readFileSync(p);
    assert.equal(b.readUInt32BE(16), 320, `${id} width`);
    assert.equal(b.readUInt32BE(20), 320, `${id} height`);
    assert.ok(b.length > 400, `${id} not empty`);
  }
});

test("stage5 resolveZombieRig: armor stages, broken armor and sled fall back to boss_basic", () => {
  assert.deepEqual(resolveZombieRig("boss_basic", 0, 0, false, armorStage), {
    base: "boss_basic",
    stage: "",
    rigged: true,
    fallbackId: "boss_basic",
  });
  assert.equal(resolveZombieRig("boss_bucket_pot", 1100, 1100, false, armorStage).stage, "");
  assert.equal(resolveZombieRig("boss_bucket_pot", 700, 1100, false, armorStage).stage, "_d1");
  assert.equal(resolveZombieRig("boss_bucket_pot", 300, 1100, false, armorStage).stage, "_d2");
  assert.deepEqual(resolveZombieRig("boss_bucket_pot", 0, 1100, false, armorStage), {
    base: "boss_basic",
    stage: "",
    rigged: true,
    fallbackId: "boss_basic",
  });
  assert.equal(resolveZombieRig("boss_tray_shield", 300, 500, false, armorStage).stage, "_d1");
  assert.equal(resolveZombieRig("boss_sushki", 100, 370, false, armorStage).stage, "_d2");
  assert.equal(resolveZombieRig("boss_sushki", 0, 370, false, armorStage).base, "boss_basic");
  assert.equal(resolveZombieRig("boss_snow_sled", 0, 0, true, armorStage).base, "boss_snow_sled");
  assert.equal(resolveZombieRig("boss_snow_sled", 0, 0, false, armorStage).base, "boss_basic");
  assert.equal(resolveZombieRig("boss_super_snowmobile", 0, 0, false, armorStage).base, "boss_super_snowmobile");
  assert.equal(resolveZombieRig("boss_cola", 0, 0, false, armorStage).base, "boss_cola");
});

test("stage5 rigLayerSprite: delta stage layers only for armor parts", () => {
  assert.equal(rigLayerSprite("boss_bucket_pot", "_d1", "head"), "boss_bucket_pot_d1_head");
  assert.equal(rigLayerSprite("boss_bucket_pot", "_d1", "torso"), "boss_bucket_pot_torso");
  assert.equal(rigLayerSprite("boss_tray_shield", "_d2", "arm_back"), "boss_tray_shield_d2_arm_back");
  assert.equal(rigLayerSprite("boss_sushki", "_d2", "torso"), "boss_sushki_d2_torso");
  assert.equal(rigLayerSprite("boss_cola", "_d1", "head"), "boss_cola_head");
  assert.equal(rigLayerSprite("boss_basic", "", "leg_front"), "boss_basic_leg_front");
});

// --- 5.2: ходьба и поедание ---

test("stage5 walk: legs move in opposite phase, knees bend during swing, arms counter-swing, cycle closed", () => {
  assert.equal(WALK_CYCLE_SEC, 1.35);
  assert.equal(GIANT_WALK_CYCLE_SEC, 2.05);
  const f0 = sampleKeyframes(WALK_TRACKS.leg_front_thigh, 0, true);
  const b0 = sampleKeyframes(WALK_TRACKS.leg_back_thigh, 0, true);
  assert.ok(Math.abs(f0.rot - 0.33) < 1e-9, `thigh front ${f0.rot}`);
  assert.ok(Math.abs(b0.rot + 0.33) < 1e-9, `legs start in opposite phase ${b0.rot}`);
  const f1 = sampleKeyframes(WALK_TRACKS.leg_front_thigh, 0.125, true);
  const b1 = sampleKeyframes(WALK_TRACKS.leg_back_thigh, 0.125, true);
  assert.ok(f1.rot > 0 && b1.rot < 0, "opposite at 0.125");
  assert.ok(Math.abs(f1.rot - 0.2333452) < 1e-5 && Math.abs(b1.rot + 0.2333452) < 1e-5);
  // сгиб колена: передняя нога в переносе (t=0.75), задняя — на полцикла раньше (t=0.25)
  const fSwing = sampleKeyframes(WALK_TRACKS.leg_front_shin, 0.75, true);
  const bSwing = sampleKeyframes(WALK_TRACKS.leg_back_shin, 0.25, true);
  assert.ok(fSwing.rot < -0.9, `front knee bends in swing ${fSwing.rot}`);
  assert.ok(bSwing.rot < -0.9, `back knee bends half a cycle earlier ${bSwing.rot}`);
  assert.ok(sampleKeyframes(WALK_TRACKS.leg_front_shin, 0.25, true).rot > -0.15, "front knee straight at stance");
  // руки в противоход: передняя рука на t=0.25 опущена (rot ~0.05), задняя идёт вперёд
  const af25 = sampleKeyframes(WALK_TRACKS.arm_front_upper, 0.25, true);
  const ab25 = sampleKeyframes(WALK_TRACKS.arm_back_upper, 0.25, true);
  const af75 = sampleKeyframes(WALK_TRACKS.arm_front_upper, 0.75, true);
  const ab75 = sampleKeyframes(WALK_TRACKS.arm_back_upper, 0.75, true);
  assert.ok(af25.rot > ab25.rot && af75.rot < ab75.rot, `arms counter-swing f=${af25.rot}/${af75.rot} b=${ab25.rot}/${ab75.rot}`);
  assert.ok(Math.abs(af25.rot - 0.05) < 1e-6);
  // корпус и голова покачиваются
  assert.ok(sampleKeyframes(WALK_TRACKS.torso, 0.25, true).rot < -0.08);
  assert.ok(Math.abs(sampleKeyframes(WALK_TRACKS.torso, 0.5, true).rot + 0.031) < 1e-3);
  assert.ok(Math.abs(sampleKeyframes(WALK_TRACKS.head, 0.25, true).rot) > 0.01);
  // цикл замкнут: t=0 и t=1 совпадают
  const fEnd = sampleKeyframes(WALK_TRACKS.leg_front_thigh, 0.9999, true);
  assert.ok(Math.abs(fEnd.rot - f0.rot) < 0.01);
});

test("stage5 computeZombiePose walk: cycle 1.35 s, giant 2.05 s, vehicle legs are static", () => {
  assert.equal(walkCycleSecFor("boss_basic", false), 1.35);
  assert.equal(walkCycleSecFor("boss_mega_gargantuar", true), 2.05);
  const normal = computeZombiePose(poseIn({ animT: 0.3375 }));
  assert.ok(Math.abs(normal.time - 0.25) < 1e-9, `normal time ${normal.time}`);
  assert.equal(normal.loop, true);
  const giant = computeZombiePose(poseIn({ rigBase: "boss_mega_gargantuar", giant: true, animT: 0.3375 }));
  assert.ok(Math.abs(giant.time - 0.3375 / 2.05) < 1e-9, `giant time ${giant.time}`);
  const sled = computeZombiePose(poseIn({ rigBase: "boss_snow_sled", vehicle: true, animT: 0.2 }));
  assert.ok(Math.abs(sampleKeyframes(sled.tracks.leg_front_thigh, 0.3, true).rot) < 1e-12);
  assert.ok(Math.abs(sampleKeyframes(sled.tracks.leg_back_thigh, 0.3, true).rot) < 1e-12);
});

test("stage5 eat: 0.44 s cycle, torso leans forward at contact, arms alternate, head nods", () => {
  assert.equal(EAT_CYCLE_SEC, 0.44);
  assert.equal(EAT_CYCLE_SEC, TIMINGS.zombie.eatCycleSec);
  assert.equal(EAT_CONTACT_T, 0.55);
  const torsoWindup = sampleKeyframes(EAT_TRACKS.torso, 0.22, true);
  const torsoContact = sampleKeyframes(EAT_TRACKS.torso, EAT_CONTACT_T, true);
  const pelvisContact = sampleKeyframes(EAT_TRACKS.pelvis, EAT_CONTACT_T, true);
  assert.ok(torsoWindup.rot > 0.05, "windup leans back");
  assert.ok(
    torsoContact.rot < -0.2 && torsoContact.y >= 4 && pelvisContact.y + torsoContact.y > 6 && pelvisContact.x + torsoContact.x < -10,
    "contact lunges body forward-down"
  );
  const headWindup = sampleKeyframes(EAT_TRACKS.head, 0.22, true);
  const headContact = sampleKeyframes(EAT_TRACKS.head, EAT_CONTACT_T, true);
  assert.ok(headWindup.rot > 0.15 && headContact.rot < -0.2, "head rears back then bites");
  // передняя рука тянется на контакте, дальняя в это время уже сжата; на t=0.05 — наоборот
  const fC = sampleKeyframes(EAT_TRACKS.arm_front_upper, EAT_CONTACT_T, true);
  const bC = sampleKeyframes(EAT_TRACKS.arm_back_upper, EAT_CONTACT_T, true);
  assert.ok(fC.rot < -0.3, `front arm reaches ${fC.rot}`);
  assert.ok(bC.rot > -0.1, `back arm not lunging at front contact ${bC.rot}`);
  const bEarly = sampleKeyframes(EAT_TRACKS.arm_back_upper, 0.05, true);
  const fEarly = sampleKeyframes(EAT_TRACKS.arm_front_upper, 0.05, true);
  assert.ok(bEarly.rot < -0.3, `back arm lunges half-cycle later ${bEarly.rot}`);
  assert.ok(fEarly.rot > -0.1, `front arm relaxed at back lunge ${fEarly.rot}`);

  // пересечение кадра контакта (включая замыкание цикла)
  assert.equal(crossedEatContact(0.5, 0.56), true);
  assert.equal(crossedEatContact(0.56, 0.6), false);
  assert.equal(crossedEatContact(0.55, 0.6), false);
  assert.equal(crossedEatContact(0.95, 0.05), false);
  assert.equal(crossedEatContact(0.4, 0.1), true);
  assert.equal(crossedEatContact(0.1, 0.3), false);

  const pose = computeZombiePose(poseIn({ state: "eat", eatPhase: 0.55 }));
  assert.equal(pose.tracks, EAT_TRACKS);
  assert.equal(pose.time, 0.55);
  assert.equal(pose.loop, true);
});

// --- 5.2: остальные состояния ---

test("stage5 states: swim, heal, shake, dash, tangled, smash, imp_throw", () => {
  assert.equal(SWIM_CYCLE_SEC, 1.15);
  const swim = computeZombiePose(poseIn({ state: "swim", animT: 0.575, inWater: true }));
  assert.ok(Math.abs(swim.time - 0.5) < 1e-9);
  assert.ok(swim.bodyRot < 0, "swim leans");
  assert.equal(swim.loop, true);
  const armsSwim = sampleKeyframes(swim.tracks.arm_front_upper, 0.25, true);
  const backSwim = sampleKeyframes(swim.tracks.arm_back_upper, 0.25, true);
  assert.ok(armsSwim.rot * backSwim.rot < 0, "swim arms alternate");

  const heal = computeZombiePose(poseIn({ state: "heal", stateT: 0.6, stateDur: 1.2 }));
  assert.equal(heal.loop, false);
  assert.ok(Math.abs(heal.time - 0.5) < 1e-9);
  assert.ok(sampleKeyframes(heal.tracks.arm_front_upper, 0.5, false).rot > 0.4, "raises juice box to mouth");
  assert.ok(sampleKeyframes(heal.tracks.head, 0.5, false).rot > 0.1, "head tilts back");

  const shake = computeZombiePose(poseIn({ state: "shake", animT: 0.05 }));
  assert.equal(shake.time, 0.25);
  assert.ok(Math.abs(sampleKeyframes(shake.tracks.head, 0.125, true).rot) > 0.2, "head shakes hard");

  const dash = computeZombiePose(poseIn({ state: "dash", animT: 0.1 }));
  assert.ok(dash.bodyRot > 0.1, "dash leans forward");
  assert.ok(dash.time > 0 && dash.time < 1);

  const tangled0 = computeZombiePose(poseIn({ state: "tangled", stateT: 1.4, stateDur: 1.4, animT: 0.1 }));
  assert.equal(tangled0.sink, 0);
  assert.equal(tangled0.alpha, 1);
  const tangledLate = computeZombiePose(poseIn({ state: "tangled", stateT: 0.05, stateDur: 1.4, animT: 0.1 }));
  assert.ok(tangledLate.sink > 40, `sinks ${tangledLate.sink}`);
  assert.ok(tangledLate.alpha < 0.2, `fades ${tangledLate.alpha}`);

  const smash = computeZombiePose(poseIn({ state: "smash", stateT: 0.225, stateDur: 0.45 }));
  assert.equal(smash.loop, false);
  assert.ok(Math.abs(smash.time - 0.5) < 1e-9);
  const wind = sampleKeyframes(smash.tracks.torso, 0.5, false);
  const hit = sampleKeyframes(smash.tracks.torso, 0.86, false);
  assert.ok(wind.rot > 0.1 && hit.rot < -0.2, "smash: backswing then slam");

  const imp = computeZombiePose(poseIn({ state: "imp_throw", stateT: 0.325, stateDur: 0.65 }));
  assert.equal(imp.loop, false);
  assert.ok(Math.abs(imp.time - 0.5) < 1e-9);
  assert.ok(sampleKeyframes(imp.tracks.arm_back_upper, 0.6, false).rot > 0.7, "arm raises the imp");
});

test("stage5 dying: 0.78 s, step 0.24 s then fall²·1.42 and alpha fade", () => {
  const dyingSec = TIMINGS.zombie.dyingSec;
  const start = computeZombiePose(poseIn({ state: "dying", stateT: dyingSec, stateDur: dyingSec }));
  assert.equal(start.alpha, 1);
  assert.equal(start.bodyRot, 0);
  // фаза шага: небольшое покачивание, без завала
  const stepPose = computeZombiePose(poseIn({ state: "dying", stateT: dyingSec * 0.9, stateDur: dyingSec }));
  assert.ok(Math.abs(stepPose.bodyRot) <= 0.06 + 1e-9);
  // завал: fall²·1.42
  const stateT = 0.2;
  const fallPose = computeZombiePose(poseIn({ state: "dying", stateT, stateDur: dyingSec }));
  const p = 1 - stateT / dyingSec;
  const stepFrac = TIMINGS.zombie.dyingStepSec / dyingSec;
  const fall = (p - stepFrac) / (1 - stepFrac);
  assert.ok(Math.abs(fallPose.bodyRot - fall * fall * 1.42) < 1e-9, `fall ${fallPose.bodyRot}`);
  assert.ok(Math.abs(fallPose.alpha - stateT / TIMINGS.zombie.dyingStepSec) < 1e-9);
  const end = computeZombiePose(poseIn({ state: "dying", stateT: 0.0001, stateDur: dyingSec }));
  assert.ok(end.bodyRot > 1.3, "lies down");
});

test("stage5 ash: 0.45 s charred with blinking eyes → 0.45 s crumble", () => {
  assert.equal(ASH_CHARRED_SEC, 0.45);
  assert.equal(ASH_CRUMBLE_SEC, 0.45);
  assert.equal(ASH_TOTAL_SEC, 0.9);
  const first = ashPose(ASH_TOTAL_SEC);
  assert.equal(first.phase, "charred");
  assert.equal(first.alpha, 1);
  let sawBlink = false;
  for (let i = 0; i <= 45; i++) {
    const p = ashPose(ASH_TOTAL_SEC - (i / 45) * (ASH_CHARRED_SEC - 0.001));
    assert.equal(p.phase, "charred");
    if (p.eyeOpen < 0.2) sawBlink = true;
  }
  assert.equal(sawBlink, true, "eyes blink while charred");
  const mid = ashPose(0.225);
  assert.equal(mid.phase, "crumble");
  assert.ok(Math.abs(mid.alpha - 0.5) < 1e-9, `alpha ${mid.alpha}`);
  const last = ashPose(0.001);
  assert.equal(last.phase, "crumble");
  assert.ok(last.alpha < 0.02);
});

// --- 5.5: бросок импа и боссы 30/40 ---

test("stage5 imp throw: parabola 0.72 s, g=1100 hits the clamped target", () => {
  assert.equal(TIMINGS.gargantuar.impFlightSec, 0.72);
  assert.equal(TIMINGS.gargantuar.impGravity, 1100);
  assert.equal(TIMINGS.gargantuar.impPauseSec, 0.65);
  assert.equal(TIMINGS.gargantuar.smashSec, 0.45);
  assert.equal(TIMINGS.gargantuar.impThrowHpRatio, 0.5);
  const sx = 1500;
  const sy = 200;
  const tx = 600;
  const ty = 500;
  const launch = impLaunch(sx, sy, tx, ty, 0.72, 1100);
  const p0 = impFlightPos(sx, sy, launch, 0);
  assert.ok(Math.abs(p0.x - sx) < 1e-9 && Math.abs(p0.y - sy) < 1e-9);
  const p1 = impFlightPos(sx, sy, launch, 0.72);
  assert.ok(Math.abs(p1.x - tx) < 1e-6, `end x ${p1.x}`);
  assert.ok(Math.abs(p1.y - ty) < 1e-6, `end y ${p1.y}`);
  // на середине полёта имп выше прямой линии старт→цель (парабола под действием g)
  const mid = impFlightPos(sx, sy, launch, 0.36);
  assert.ok(mid.y < (sy + ty) / 2 - 20, `arc above straight line ${mid.y}`);
  assert.ok(Math.abs(mid.vy - (launch.vy + 1100 * 0.36)) < 1e-9);
  // кламп цели у дома
  assert.equal(clampImpTargetX(0, 384, 114), 384 + 57);
  assert.equal(clampImpTargetX(5000, 384, 114), 384 + 114 * 8.5);
  assert.equal(clampImpTargetX(900, 384, 114), 900);
  const normal = clampImpTargetX(700, 384, 114);
  assert.equal(normal, 700);
});

test("stage5 bosses 30/40: mega gargantuar and super snowmobile are the final bosses", () => {
  const lv30 = LEVELS[29];
  const lv40 = LEVELS[39];
  const hasInLast = (waves: typeof lv30.waves, id: string) => waves[waves.length - 1].groups.some((g) => g.z === id);
  assert.equal(hasInLast(lv30.waves, "boss_mega_gargantuar"), true);
  assert.equal(hasInLast(lv40.waves, "boss_super_snowmobile"), true);
  assert.equal(lv30.loc, "pool");
  assert.equal(lv40.loc, "roof");
  assert.equal(ZOMBIES.boss_mega_gargantuar.smash, true);
  assert.equal(ZOMBIES.boss_super_snowmobile.smash, true);
  assert.equal(ZOMBIES.boss_super_snowmobile.hp, 6000);
  assert.equal(ZOMBIES.boss_mega_gargantuar.hp, 3000);
  assert.equal(ZOMBIES.boss_mini_imp.scale, 0.72);
  assert.equal(TIMINGS.snowmobile.boulderSec, 3.5);
});

// --- 5.1/5.2: слои и RigRenderer.drawRig ---

test("stage5 buildZombieRigLayers: draw order, armor stage sprites, lost arm/head hidden, skinned meshes attached", () => {
  const tracks = WALK_TRACKS;
  const all = buildZombieRigLayers("boss_basic", "", tracks);
  assert.deepEqual(
    all.map((l) => l.spriteId),
    ["boss_basic_leg_back", "boss_basic_arm_back", "boss_basic_leg_front", "boss_basic_torso", "boss_basic_head", "boss_basic_arm_front"]
  );
  for (const l of all) {
    assert.ok(l.mesh.vertices.length >= 9, `${l.spriteId} mesh vertices`);
    assert.equal(l.mesh.indices.length % 3, 0, `${l.spriteId} mesh triangles`);
    assert.ok(l.mesh.indices.length > 0, `${l.spriteId} has triangles`);
    assert.ok(l.mesh.bbox[2] > l.mesh.bbox[0] && l.mesh.bbox[3] > l.mesh.bbox[1], `${l.spriteId} bbox`);
  }
  // передний локоть сгибается: mesh передней руки привязан к плечу/предплечью
  const armFront = all.find((l) => l.part === "arm_front")!;
  const bonesInWeights = new Set(armFront.mesh.vertices.flatMap((v) => v.weights.map((w) => w.bone)));
  assert.ok(bonesInWeights.has("arm_front_upper") && bonesInWeights.has("arm_front_forearm"));
  const pot = buildZombieRigLayers("boss_bucket_pot", "_d2", tracks);
  assert.equal(pot.find((l) => l.spriteId === "boss_bucket_pot_d2_head") !== undefined, true);
  assert.equal(pot.some((l) => l.spriteId === "boss_bucket_pot_torso"), true);
  const tray = buildZombieRigLayers("boss_tray_shield", "_d1", tracks);
  assert.equal(tray.some((l) => l.spriteId === "boss_tray_shield_d1_arm_back"), true);
  const armLost = buildZombieRigLayers("boss_basic", "", tracks, { armLost: true });
  assert.equal(armLost.length, 5);
  assert.equal(armLost.some((l) => l.spriteId.endsWith("arm_back")), false);
  const headLost = buildZombieRigLayers("boss_basic", "", tracks, { headLost: true });
  assert.equal(headLost.some((l) => l.spriteId.endsWith("_head")), false);
  assert.equal(headLost.length, 5);
});

test("stage5 drawSkinnedRig draws all six zombie layers as textured triangles in draw order", () => {
  const order: string[] = [];
  const tris: { x: number; y: number }[] = [];
  let outline: [number, number] | null = null;
  const ctx = {
    globalAlpha: 1,
    save() {},
    restore() {},
    beginPath() {},
    moveTo(x: number, y: number) {
      if (!outline) outline = [x, y];
    },
    lineTo() {},
    closePath() {},
    clip() {
      if (outline) tris.push({ x: outline[0], y: outline[1] });
      outline = null;
    },
    transform() {},
    drawImage(img: { __id?: string }) {
      if (order[order.length - 1] !== img.__id) order.push(img.__id ?? "");
    },
  } as unknown as CanvasRenderingContext2D;
  const provider: RigSpriteProvider = {
    get: (id: string) => ({ __id: id, width: 320, height: 320 } as unknown as HTMLImageElement),
    getDrawable: (id: string) => ({ __id: id, width: 320, height: 320 } as unknown as CanvasImageSource),
    drawUnitAnchored: () => false,
    drawCentered: () => false,
  };
  const rig = new RigRenderer(provider);
  const layers = buildZombieRigLayers("boss_basic", "", WALK_TRACKS);
  const n = rig.drawSkinnedRig(ctx, layers, 0, 0, WALK_TRACKS, 0.25, { base: "boss_basic", scale: 0.5 });
  assert.equal(n, 6);
  assert.deepEqual(order, [
    "boss_basic_leg_back",
    "boss_basic_arm_back",
    "boss_basic_leg_front",
    "boss_basic_torso",
    "boss_basic_head",
    "boss_basic_arm_front",
  ]);
  const expectedTris = layers.reduce((s, l) => s + l.mesh.indices.length / 3, 0);
  assert.equal(tris.length, expectedTris, "one clipped textured triangle per mesh triangle");
  // скиннинг реально двигает вершины: сетка ноги деформируется относительно покоя
  const leg = layers.find((l) => l.part === "leg_back")!;
  const skinned = skinMesh(leg.mesh, computeBoneMatrices(skeletonFor("boss_basic"), sampleBonePose(WALK_TRACKS, 0.25)));
  let maxShift = 0;
  for (let i = 0; i < leg.mesh.vertices.length; i++) {
    const v = leg.mesh.vertices[i];
    maxShift = Math.max(maxShift, Math.hypot(skinned[i * 2] - v.x, skinned[i * 2 + 1] - v.y));
  }
  assert.ok(maxShift > 5, `leg mesh deforms at t=0.25 (max shift ${maxShift})`);
});

test("stage5 drawSkinnedRig returns 0 when layer sprites are missing", () => {
  const provider: RigSpriteProvider = {
    get: () => undefined,
    drawUnitAnchored: () => false,
    drawCentered: () => false,
  };
  const rig = new RigRenderer(provider);
  const ctx = { save() {}, restore() {}, globalAlpha: 1 } as unknown as CanvasRenderingContext2D;
  const layers = buildZombieRigLayers("boss_basic", "", WALK_TRACKS);
  assert.equal(rig.drawSkinnedRig(ctx, layers, 0, 0, WALK_TRACKS, 0, { base: "boss_basic" }), 0);
});

test("stage5 samplePart returns interpolated keyframe for tests", () => {
  const k = samplePart(WALK_TRACKS, "leg_back_shin", 0.25);
  assert.ok(k.rot < -0.7, `back shin bends at 0.25: ${k.rot}`);
  const foot = samplePart(WALK_TRACKS, "leg_front_foot", 0.25);
  assert.ok(Math.abs(foot.rot + 0.85 * samplePart(WALK_TRACKS, "leg_front_shin", 0.25).rot) < 0.02);
  assert.equal(foot.x, 0);
  assert.equal(foot.y, 0);
});
