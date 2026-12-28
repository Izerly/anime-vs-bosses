import assert from "node:assert/strict";
import test from "node:test";
import {
  MAT_IDENTITY,
  REST_BONE_POSE,
  ZOMBIE_BONE_NAMES,
  applyMat,
  boneLocalMatrix,
  buildLayerMesh,
  computeBoneMatrices,
  layerMeshFor,
  meshResolution,
  mulMat,
  skeletonFor,
  skinMesh,
  weightsAt,
  type Mat2D,
} from "../../src/game/skin2d";
import { ZOMBIE_SKELETONS, type ZombieBoneName, type ZombieMeshPart } from "../../src/game/zombieSkeleton";
import { solveTriangleTransform } from "../../src/game/RigRenderer";

const PARTS: ZombieMeshPart[] = ["leg_back", "leg_front", "arm_back", "arm_front", "head", "torso"];

const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

test("zombieSkeleton: 13 rigs, full bone set, valid parents and pivots inside the 320×320 sprite", () => {
  const rigs = Object.keys(ZOMBIE_SKELETONS);
  assert.equal(rigs.length, 13);
  assert.equal(ZOMBIE_BONE_NAMES.length, 13);
  assert.equal(new Set(ZOMBIE_BONE_NAMES).size, 13);
  for (const rig of rigs) {
    const skel = ZOMBIE_SKELETONS[rig];
    for (const bone of ZOMBIE_BONE_NAMES) {
      const def = skel.bones[bone];
      assert.ok(def, `${rig}.${bone} exists`);
      assert.ok(def.x >= 0 && def.x <= 320 && def.y >= 0 && def.y <= 320, `${rig}.${bone} pivot ${def.x},${def.y}`);
      if (bone === "pelvis") assert.equal(def.parent, null, `${rig} pelvis is root`);
      else {
        assert.ok(def.parent && ZOMBIE_BONE_NAMES.includes(def.parent), `${rig}.${bone} parent ${def.parent}`);
        // родитель не потомок: поднимаемся до корня без циклов
        let cur: ZombieBoneName | null = def.parent;
        let guard = 0;
        while (cur) {
          assert.ok(guard++ < ZOMBIE_BONE_NAMES.length, `${rig}.${bone} hierarchy acyclic`);
          cur = skel.bones[cur].parent;
        }
      }
    }
    for (const part of PARTS) {
      const bb = skel.bbox[part];
      assert.ok(bb[0] >= 0 && bb[1] >= 0 && bb[2] <= 320 && bb[3] <= 320, `${rig}.${part} bbox inside 320`);
      assert.ok(bb[2] > bb[0] && bb[3] > bb[1], `${rig}.${part} bbox non-empty ${bb}`);
    }
  }
});

test("skeletonFor returns the rig skeleton or falls back to boss_basic", () => {
  assert.equal(skeletonFor("boss_sushki"), ZOMBIE_SKELETONS.boss_sushki);
  assert.equal(skeletonFor("unknown_rig"), ZOMBIE_SKELETONS.boss_basic);
});

test("mulMat / applyMat: identity, order of composition and translation", () => {
  const id = MAT_IDENTITY;
  const t: Mat2D = [1, 0, 0, 1, 10, -5];
  const r: Mat2D = [0, 1, -1, 0, 0, 0]; // поворот на +90° (по часовой при y вниз)
  assert.deepEqual(mulMat(id, t), t);
  assert.deepEqual(mulMat(t, id), t);
  // mulMat(m, n) сначала применяет n, потом m
  const tr = mulMat(t, r);
  const p = applyMat(tr, 1, 0);
  assert.ok(near(p[0], 10) && near(p[1], 1 - 5), `translate(rotate(1,0)) = ${p}`);
  const rt = mulMat(r, t);
  const q = applyMat(rt, 1, 0);
  assert.ok(near(q[0], -(-5)) && near(q[1], 11 - 0), `rotate(translate(1,0)) = ${q}`);
  // тест ассоциативности
  const a: Mat2D = [1.2, 0.3, -0.4, 0.8, 5, 7];
  const left = mulMat(mulMat(a, t), r);
  const right = mulMat(a, mulMat(t, r));
  for (let i = 0; i < 6; i++) assert.ok(near(left[i], right[i]));
});

test("boneLocalMatrix: rest is identity, rotation happens around the bone pivot", () => {
  const def = ZOMBIE_SKELETONS.boss_basic.bones.head;
  assert.deepEqual(boneLocalMatrix(def, {}), MAT_IDENTITY);
  assert.deepEqual(boneLocalMatrix(def, REST_BONE_POSE), MAT_IDENTITY);
  const rot = boneLocalMatrix(def, { rot: Math.PI / 2 });
  const pivot = applyMat(rot, def.x, def.y);
  assert.ok(near(pivot[0], def.x) && near(pivot[1], def.y), "pivot stays in place");
  const right = applyMat(rot, def.x + 10, def.y);
  assert.ok(near(right[0], def.x) && near(right[1], def.y + 10), `clockwise rotation ${right}`);
  const scaled = boneLocalMatrix(def, { x: 3, y: -4, sx: 2, sy: 0.5 });
  const atPivot = applyMat(scaled, def.x, def.y);
  assert.ok(near(atPivot[0], def.x + 3) && near(atPivot[1], def.y - 4), "pivot shifted by offset");
});

test("computeBoneMatrices: hierarchy propagates parent rotations to children, rest pose is identity", () => {
  const skel = skeletonFor("boss_basic");
  const rest = computeBoneMatrices(skel, {});
  for (const name of ZOMBIE_BONE_NAMES) assert.deepEqual(rest[name], MAT_IDENTITY, `${name} rest identity`);
  const mats = computeBoneMatrices(skel, { torso: { rot: 0.4 } });
  // голова наследует поворот торса вокруг пивота торса
  const headDef = skel.bones.head;
  const torsoDef = skel.bones.torso;
  const moved = applyMat(mats.head, headDef.x, headDef.y);
  const dx = headDef.x - torsoDef.x;
  const dy = headDef.y - torsoDef.y;
  const expX = torsoDef.x + dx * Math.cos(0.4) - dy * Math.sin(0.4);
  const expY = torsoDef.y + dx * Math.sin(0.4) + dy * Math.cos(0.4);
  assert.ok(near(moved[0], expX, 1e-6) && near(moved[1], expY, 1e-6), `head follows torso ${moved} vs ${expX},${expY}`);
  // предплечье получает и поворот плеча, и свой собственный
  const arm = computeBoneMatrices(skel, { arm_front_upper: { rot: 0.5 }, arm_front_forearm: { rot: 0.3 } });
  const elbow = skel.bones.arm_front_forearm;
  const elbowWorld = applyMat(arm.arm_front_forearm, elbow.x, elbow.y);
  const viaUpper = applyMat(arm.arm_front_upper, elbow.x, elbow.y);
  assert.ok(near(elbowWorld[0], viaUpper[0], 1e-6) && near(elbowWorld[1], viaUpper[1], 1e-6), "elbow pivot stays on upper arm");
  // независимая ветка (нога) не двигается от поворота руки
  assert.deepEqual(arm.leg_back_thigh, MAT_IDENTITY);
});

test("weightsAt: normalized weights, head rigid, smooth knee and elbow bands", () => {
  const skel = skeletonFor("boss_basic");
  const sum = (b: ZombieBoneName, x: number, y: number, part: ZombieMeshPart) => {
    const ws = weightsAt(skel, part, x, y);
    let total = 0;
    for (const w of ws) total += w.weight;
    return { ws, total };
  };
  assert.deepEqual(sum("head", 180, 60, "head").ws, [{ bone: "head", weight: 1 }]);
  const chest = sum("torso", 190, 120, "torso");
  assert.deepEqual(chest.ws, [{ bone: "torso", weight: 1 }]);
  const belowWaist = sum("torso", 190, skel.bones.pelvis.y + 16, "torso");
  assert.deepEqual(belowWaist.ws, [{ bone: "pelvis", weight: 1 }]);
  const waist = sum("torso", 190, skel.bones.pelvis.y, "torso");
  assert.equal(waist.ws.length, 2);
  assert.ok(near(waist.total, 1));
  assert.ok(waist.ws.every((w) => w.weight > 0 && w.weight < 1));

  const sh = skel.bones.arm_front_upper;
  const el = skel.bones.arm_front_forearm;
  const shoulder = sum("arm", sh.x + 2, sh.y, "arm_front");
  assert.ok(near(shoulder.total, 1));
  assert.ok(shoulder.ws.some((w) => w.bone === "arm_front_upper" && w.weight > 0.5));
  const forearm = sum("arm", el.x, el.y, "arm_front");
  assert.ok(near(forearm.total, 1));
  const band = Math.max(7, Math.hypot(el.x - sh.x, el.y - sh.y) * 0.24);
  const ux = (el.x - sh.x) / Math.hypot(el.x - sh.x, el.y - sh.y);
  const uy = (el.y - sh.y) / Math.hypot(el.x - sh.x, el.y - sh.y);
  const s = Math.hypot(el.x - sh.x, el.y - sh.y) - band * 0.5;
  const mid = sum("arm", sh.x + ux * s, sh.y + uy * s, "arm_front");
  assert.ok(mid.ws.some((w) => w.bone === "arm_front_upper" && w.weight > 0));
  assert.ok(mid.ws.some((w) => w.bone === "arm_front_forearm" && w.weight > 0));
  assert.ok(near(mid.total, 1));

  const hip = skel.bones.leg_front_thigh;
  const knee = skel.bones.leg_front_shin;
  const ankle = skel.bones.leg_front_foot;
  const thighW = sum("leg", hip.x, hip.y + 4, "leg_front");
  assert.ok(thighW.ws.some((w) => w.bone === "leg_front_thigh"));
  assert.ok(near(thighW.total, 1));
  const kneeW = sum("leg", knee.x, knee.y, "leg_front");
  assert.ok(kneeW.ws.length === 2 && near(kneeW.total, 1), "knee blends thigh/shin");
  const footW = sum("leg", ankle.x, ankle.y + 4, "leg_front");
  assert.ok(footW.ws.some((w) => w.bone === "leg_front_foot" && w.weight > 0.5));
  assert.ok(near(footW.total, 1));
  // задняя нога использует кости leg_back_*
  const back = weightsAt(skel, "leg_back", knee.x, knee.y);
  assert.ok(back.every((w) => w.bone.startsWith("leg_back_")));
});

test("buildLayerMesh: regular grid, UV = sprite coords / 320, triangle count = 2 × cells", () => {
  const skel = skeletonFor("boss_sushki");
  for (const part of PARTS) {
    const mesh = buildLayerMesh(skel, part);
    const { nx, ny } = meshResolution(part, skel.bbox[part]);
    assert.equal(mesh.nx, nx);
    assert.equal(mesh.ny, ny);
    assert.equal(mesh.vertices.length, (nx + 1) * (ny + 1), `${part} vertices`);
    assert.equal(mesh.indices.length, nx * ny * 6, `${part} indices`);
    assert.deepEqual(mesh.bbox, skel.bbox[part]);
    for (const v of mesh.vertices) {
      assert.ok(near(v.u, v.x / 320) && near(v.v, v.y / 320), `${part} uv`);
      assert.ok(v.x >= mesh.bbox[0] - 1e-9 && v.x <= mesh.bbox[2] + 1e-9);
      assert.ok(v.y >= mesh.bbox[1] - 1e-9 && v.y <= mesh.bbox[3] + 1e-9);
      assert.ok(v.weights.length > 0);
    }
    let maxIndex = -1;
    for (const idx of mesh.indices) {
      assert.ok(Number.isInteger(idx) && idx >= 0 && idx < mesh.vertices.length, `${part} index in range`);
      maxIndex = Math.max(maxIndex, idx);
    }
    assert.equal(maxIndex, mesh.vertices.length - 1, `${part} all vertices referenced`);
  }
  // длинные конечности получают больше делений вдоль длинной оси
  const leg = buildLayerMesh(skel, "leg_front");
  assert.ok(leg.ny > leg.nx, "tall leg mesh has more rows than columns");
});

test("layerMeshFor caches meshes per base:part", () => {
  const a = layerMeshFor("boss_basic", "torso");
  const b = layerMeshFor("boss_basic", "torso");
  assert.equal(a, b);
  const c = layerMeshFor("boss_sushki", "torso");
  assert.notEqual(a, c);
  assert.deepEqual(c.bbox, ZOMBIE_SKELETONS.boss_sushki.bbox.torso);
});

test("skinMesh: identity keeps rest positions, translation shifts, linear blend averages two bones", () => {
  const skel = skeletonFor("boss_basic");
  const mesh = buildLayerMesh(skel, "head");
  const rest = skinMesh(mesh, computeBoneMatrices(skel, {}));
  for (let i = 0; i < mesh.vertices.length; i++) {
    assert.ok(near(rest[i * 2], mesh.vertices[i].x) && near(rest[i * 2 + 1], mesh.vertices[i].y));
  }
  const moved = skinMesh(mesh, computeBoneMatrices(skel, { head: { x: 12, y: -7 } }));
  for (let i = 0; i < mesh.vertices.length; i++) {
    assert.ok(near(moved[i * 2], mesh.vertices[i].x + 12, 1e-5));
    assert.ok(near(moved[i * 2 + 1], mesh.vertices[i].y - 7, 1e-5));
  }
  // ручная проверка линейного смешивания на вершине торса в поясе (веса torso/pelvis)
  const torso = buildLayerMesh(skel, "torso");
  const v = torso.vertices.find((vv) => vv.weights.length === 2)!;
  assert.ok(v, "there is a blended vertex");
  const mats = {
    ...computeBoneMatrices(skel, {}),
    torso: [1, 0, 0, 1, 10, 0] as Mat2D,
    pelvis: [1, 0, 0, 1, -10, 0] as Mat2D,
  };
  const sk = skinMesh(torso, mats);
  const idx = torso.vertices.indexOf(v);
  const wTorso = v.weights.find((w) => w.bone === "torso")!.weight;
  const wPelvis = v.weights.find((w) => w.bone === "pelvis")!.weight;
  assert.ok(near(sk[idx * 2], v.x + 10 * wTorso - 10 * wPelvis, 1e-5));
  assert.ok(near(sk[idx * 2 + 1], v.y, 1e-5));
});

test("solveTriangleTransform maps source triangle vertices exactly onto destination triangle", () => {
  const src: [[number, number], [number, number], [number, number]] = [
    [10, 20],
    [110, 20],
    [10, 120],
  ];
  const dst: [[number, number], [number, number], [number, number]] = [
    [40, 50],
    [140, 40],
    [60, 160],
  ];
  const m = solveTriangleTransform(src, dst);
  assert.ok(m);
  for (let i = 0; i < 3; i++) {
    const p = applyMat(m!, src[i][0], src[i][1]);
    assert.ok(near(p[0], dst[i][0], 1e-6) && near(p[1], dst[i][1], 1e-6), `vertex ${i}: ${p} vs ${dst[i]}`);
  }
  // вырожденный исходный треугольник → null
  assert.equal(solveTriangleTransform([[0, 0], [10, 10], [20, 20]], dst), null);
});
