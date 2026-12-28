import {
  ZOMBIE_SKELETONS,
  type ZombieBoneDef,
  type ZombieBoneName,
  type ZombieMeshPart,
  type ZombieRigSkeleton,
} from "./zombieSkeleton";

/**
 * 2D-скелет и линейное смешивание весов (Linear Blend Skinning) для рига зомби.
 * Чистая математика без DOM: используется и в браузерном рендере (RigRenderer),
 * и в проверочной раскадровке (scripts/render_walk_check.mjs), и в юнит-тестах.
 *
 * Матрицы — аффинные 2D в конвенции Canvas: [a, b, c, d, e, f]:
 *   x' = a*x + c*y + e,  y' = b*x + d*y + f.
 * Кость в покое даёт единичную матрицу; анимационная матрица кости вращает/сдвигает
 * её потомков вокруг пивота `(def.x, def.y)` в системе координат родителя.
 */

export type Mat2D = readonly [number, number, number, number, number, number];

export const MAT_IDENTITY: Mat2D = [1, 0, 0, 1, 0, 0];

export interface BonePose {
  /** Смещение кости (в px спрайта 320×320), в системе родителя. */
  x: number;
  y: number;
  /** Поворот вокруг пивота (rad), положительный — по часовой стрелке на экране (y вниз). */
  rot: number;
  /** Масштаб (дыхание, squash/stretch). */
  sx: number;
  sy: number;
}

export type BonePoseMap = Partial<Record<ZombieBoneName, Partial<BonePose>>>;

export const REST_BONE_POSE: Readonly<BonePose> = Object.freeze({ x: 0, y: 0, rot: 0, sx: 1, sy: 1 });

export const ZOMBIE_BONE_NAMES: readonly ZombieBoneName[] = [
  "pelvis",
  "torso",
  "head",
  "arm_front_upper",
  "arm_front_forearm",
  "arm_back_upper",
  "arm_back_forearm",
  "leg_front_thigh",
  "leg_front_shin",
  "leg_front_foot",
  "leg_back_thigh",
  "leg_back_shin",
  "leg_back_foot",
];

/** Умножение матриц: `m * n` (сначала применяется n, затем m). */
export function mulMat(m: Mat2D, n: Mat2D): Mat2D {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function applyMat(m: Mat2D, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** Анимационная матрица кости в системе координат родителя: T(pivot + offset) · R · S · T(-pivot). */
export function boneLocalMatrix(def: ZombieBoneDef, pose: Partial<BonePose> = {}): Mat2D {
  const p: BonePose = { ...REST_BONE_POSE, ...pose };
  if (p.rot === 0 && p.x === 0 && p.y === 0 && p.sx === 1 && p.sy === 1) return MAT_IDENTITY;
  const cos = Math.cos(p.rot);
  const sin = Math.sin(p.rot);
  const a = cos * p.sx + 0;
  const b = sin * p.sx + 0;
  const c = -(sin * p.sy) + 0;
  const d = cos * p.sy + 0;
  const px = def.x;
  const py = def.y;
  return [a, b, c, d, px + p.x - (a * px + c * py) + 0, py + p.y - (b * px + d * py) + 0];
}

/** Мировые матрицы всех костей: потомок наследует трансформацию родителя (иерархия root→child). */
export function computeBoneMatrices(skel: ZombieRigSkeleton, poses: BonePoseMap = {}): Record<ZombieBoneName, Mat2D> {
  const out = {} as Record<ZombieBoneName, Mat2D>;
  const compute = (name: ZombieBoneName): Mat2D => {
    const cached = out[name];
    if (cached) return cached;
    const def = skel.bones[name];
    const local = boneLocalMatrix(def, poses[name]);
    const m = def.parent ? mulMat(compute(def.parent), local) : local;
    out[name] = m;
    return m;
  };
  for (const name of ZOMBIE_BONE_NAMES) compute(name);
  return out;
}

export function skeletonFor(base: string): ZombieRigSkeleton {
  return ZOMBIE_SKELETONS[base] ?? ZOMBIE_SKELETONS.boss_basic;
}

export interface SkinWeight {
  bone: ZombieBoneName;
  weight: number;
}

export interface MeshVertex {
  /** Координаты в покое (px спрайта 320×320). */
  x: number;
  y: number;
  /** UV (доля спрайта). */
  u: number;
  v: number;
  weights: SkinWeight[];
}

export interface LayerMesh {
  part: ZombieMeshPart;
  /** [x0, y0, x1, y1] области сетки в px спрайта. */
  bbox: readonly [number, number, number, number];
  nx: number;
  ny: number;
  vertices: MeshVertex[];
  /** Индексы треугольников (по 3 на треугольник). */
  indices: number[];
}

function smooth01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

/** Разрешение сетки слоя: длинная ось получает больше делений (плавный сгиб колена/локтя). */
export function meshResolution(part: ZombieMeshPart, bbox: readonly [number, number, number, number]): { nx: number; ny: number } {
  const w = Math.max(1, bbox[2] - bbox[0]);
  const h = Math.max(1, bbox[3] - bbox[1]);
  const tall = h >= w;
  switch (part) {
    case "head":
      return { nx: 2, ny: 2 };
    case "torso":
      return tall ? { nx: 2, ny: 4 } : { nx: 4, ny: 2 };
    case "arm_front":
    case "arm_back":
      return tall ? { nx: 2, ny: 6 } : { nx: 6, ny: 2 };
    case "leg_front":
    case "leg_back":
      return tall ? { nx: 2, ny: 10 } : { nx: 10, ny: 2 };
  }
}

/** Веса костей для точки слоя (px спрайта): где кость «сидит» в силуэте. */
export function weightsAt(skel: ZombieRigSkeleton, part: ZombieMeshPart, x: number, y: number): SkinWeight[] {
  const b = skel.bones;
  if (part === "head") {
    return [{ bone: "head", weight: 1 }];
  }
  if (part === "torso") {
    const waistY = b.pelvis.y;
    const band = 14;
    const wTorso = smooth01((waistY + band - y) / (2 * band));
    if (wTorso >= 0.999) return [{ bone: "torso", weight: 1 }];
    if (wTorso <= 0.001) return [{ bone: "pelvis", weight: 1 }];
    return [
      { bone: "torso", weight: wTorso },
      { bone: "pelvis", weight: 1 - wTorso },
    ];
  }
  if (part === "arm_front" || part === "arm_back") {
    const side = part === "arm_front" ? "arm_front" : "arm_back";
    const sh = b[`${side}_upper` as ZombieBoneName];
    const el = b[`${side}_forearm` as ZombieBoneName];
    const dx = el.x - sh.x;
    const dy = el.y - sh.y;
    const elbowS = Math.max(12, Math.hypot(dx, dy));
    const ux = dx / elbowS;
    const uy = dy / elbowS;
    const s = (x - sh.x) * ux + (y - sh.y) * uy;
    const band = Math.max(7, elbowS * 0.24);
    const wFore = smooth01((s - (elbowS - band)) / (2 * band));
    const wRoot = 0.45 * (1 - smooth01(s / 12));
    const wUpper = (1 - wFore) * (1 - wRoot);
    const out: SkinWeight[] = [];
    if (wFore > 0.001) out.push({ bone: `${side}_forearm` as ZombieBoneName, weight: wFore });
    if (wUpper > 0.001) out.push({ bone: `${side}_upper` as ZombieBoneName, weight: wUpper });
    if (wRoot > 0.001) out.push({ bone: "torso", weight: wRoot });
    return normalizeWeights(out);
  }
  const side = part === "leg_front" ? "leg_front" : "leg_back";
  const hip = b[`${side}_thigh` as ZombieBoneName];
  const knee = b[`${side}_shin` as ZombieBoneName];
  const ankle = b[`${side}_foot` as ZombieBoneName];
  const bandKnee = Math.max(9, (ankle.y - hip.y) * 0.18);
  const bandAnkle = Math.max(6, (ankle.y - hip.y) * 0.11);
  const wShin = smooth01((y - (knee.y - bandKnee)) / (2 * bandKnee));
  const wFootRaw = smooth01((y - (ankle.y - bandAnkle)) / (2 * bandAnkle));
  const wThigh = 1 - wShin;
  const wShinReal = wShin * (1 - wFootRaw);
  const out: SkinWeight[] = [];
  if (wThigh > 0.001) out.push({ bone: `${side}_thigh` as ZombieBoneName, weight: wThigh });
  if (wShinReal > 0.001) out.push({ bone: `${side}_shin` as ZombieBoneName, weight: wShinReal });
  if (wFootRaw > 0.001) out.push({ bone: `${side}_foot` as ZombieBoneName, weight: wFootRaw });
  return normalizeWeights(out);
}

function normalizeWeights(ws: SkinWeight[]): SkinWeight[] {
  let sum = 0;
  for (const w of ws) sum += w.weight;
  if (sum <= 0) return ws;
  for (const w of ws) w.weight /= sum;
  return ws;
}

/** Строит регуляторную сетку слоя (nx×ny ячеек) с весами костей в вершинах. */
export function buildLayerMesh(skel: ZombieRigSkeleton, part: ZombieMeshPart): LayerMesh {
  const bbox = skel.bbox[part] ?? ([0, 0, 320, 320] as const);
  const { nx, ny } = meshResolution(part, bbox);
  const [x0, y0, x1, y1] = bbox;
  const vertices: MeshVertex[] = [];
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      const y = y0 + ((y1 - y0) * j) / ny;
      vertices.push({ x, y, u: x / 320, v: y / 320, weights: weightsAt(skel, part, x, y) });
    }
  }
  const indices: number[] = [];
  const row = nx + 1;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * row + i;
      const bIdx = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, bIdx, c, bIdx, d, c);
    }
  }
  return { part, bbox: [x0, y0, x1, y1], nx, ny, vertices, indices };
}

/** Линейное смешивание: v' = Σ w_b · (M_b · v). Возвращает плоский массив [x0, y0, x1, y1, ...]. */
export function skinMesh(mesh: LayerMesh, mats: Record<ZombieBoneName, Mat2D>): Float32Array {
  const out = new Float32Array(mesh.vertices.length * 2);
  for (let i = 0; i < mesh.vertices.length; i++) {
    const v = mesh.vertices[i];
    let px = 0;
    let py = 0;
    for (const w of v.weights) {
      const m = mats[w.bone] ?? MAT_IDENTITY;
      px += w.weight * (m[0] * v.x + m[2] * v.y + m[4]);
      py += w.weight * (m[1] * v.x + m[3] * v.y + m[5]);
    }
    out[i * 2] = px;
    out[i * 2 + 1] = py;
  }
  return out;
}

/** Кэш мешей по ключу `base:part`. */
const MESH_CACHE = new Map<string, LayerMesh>();

export function layerMeshFor(base: string, part: ZombieMeshPart): LayerMesh {
  const key = `${base}:${part}`;
  let m = MESH_CACHE.get(key);
  if (!m) {
    m = buildLayerMesh(skeletonFor(base), part);
    MESH_CACHE.set(key, m);
  }
  return m;
}
