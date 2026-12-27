import { PLANTS, type PlantDef } from "../config/plants";
import { LOCATIONS, type LocationId } from "../config/levels";

export const GRID_COLS = 9;
export const CANVAS_W = 1600;
export const CANVAS_H = 900;

export interface GridGeometry {
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
  cellW: number;
  cellH: number;
  rows: number;
}

/**
 * Single source of truth for PvZ-proportioned playfield geometry.
 * Matches classic PvZ: lawn fills ~75% of screen height and ~65% of screen width,
 * leaving left patio (~19.5%) for house & mowers and right (~15.5%) for evergreen bushes.
 */
export function getGridGeometry(loc: LocationId): GridGeometry {
  const rows = LOCATIONS[loc].rows;
  if (loc === "pool") {
    const gridX = 384;
    const gridY = 178;
    const gridW = 990; // 9 * 110 px matching stage_pool_raw
    const gridH = 690; // 6 * 115 px (rows 2 & 3 align inside marble rim)
    return { gridX, gridY, gridW, gridH, cellW: gridW / GRID_COLS, cellH: gridH / rows, rows };
  }
  if (loc === "night") {
    const gridX = 378;
    const gridY = 146;
    const gridW = 1053; // 9 * 117 px matching stage_yard_night_raw
    const gridH = 720; // 5 * 144 px
    return { gridX, gridY, gridW, gridH, cellW: gridW / GRID_COLS, cellH: gridH / rows, rows };
  }
  if (loc === "roof") {
    const gridX = 274;
    const gridY = 228;
    const gridW = 1152; // 9 * 128 px matching stage_roof_raw_v3 (tiles extend to right border)
    const gridH = 600; // 5 * 120 px (+92 px left slope tapering smoothly to bottom gutter)
    return { gridX, gridY, gridW, gridH, cellW: gridW / GRID_COLS, cellH: gridH / rows, rows };
  }
  const gridX = 384;
  const gridY = 186;
  const gridW = 1026; // 9 * 114 px
  const gridH = 660; // 5 * 132 px
  return {
    gridX,
    gridY,
    gridW,
    gridH,
    cellW: gridW / GRID_COLS,
    cellH: gridH / rows,
    rows,
  };
}

export function rowFootY(g: GridGeometry, row: number): number {
  return g.gridY + (row + 0.88) * g.cellH;
}

export function cellCenterX(g: GridGeometry, col: number): number {
  return g.gridX + (col + 0.5) * g.cellW;
}

export function roofSlopeOffsetY(loc: LocationId, x: number, g: GridGeometry, row = 2): number {
  if (loc !== "roof") return 0;
  const ridgeX = g.gridX + 4.2 * g.cellW;
  if (x >= ridgeX) return 0;
  const ratio = Math.min(1, (ridgeX - x) / (4.2 * g.cellW));
  const rowFrac = (row + 0.88) / g.rows;
  return ratio * 92 * (1 - rowFrac);
}

export function roofRowAt(loc: LocationId, x: number, y: number, g: GridGeometry): number {
  if (loc !== "roof") return Math.floor((y - g.gridY) / g.cellH);
  const ridgeX = g.gridX + 4.2 * g.cellW;
  const ratio = x < ridgeX ? Math.min(1, (ridgeX - x) / (4.2 * g.cellW)) : 0;
  const topY = g.gridY + ratio * 92;
  const botY = g.gridY + g.gridH;
  return Math.floor(((y - topY) / Math.max(1, botY - topY)) * g.rows);
}

export function cellTerrain(loc: LocationId, row: number): "land" | "water" | "roof" {
  if (loc === "roof") return "roof";
  if (LOCATIONS[loc].waterRows.includes(row)) return "water";
  return "land";
}

export function isMushroom(def: PlantDef): boolean {
  return def.mushroom === true;
}

export function isSleeping(def: PlantDef, loc: LocationId): boolean {
  return isMushroom(def) && !LOCATIONS[loc].night;
}

export interface CellState {
  pot: boolean;
  lily: boolean;
  plantId: string | null;
  armor: number;
  grave: boolean;
  /** Секунды до исчезновения кратера от Судьбогриба (0/undefined — можно сажать). */
  craterT?: number;
  /** HP горшка на Крыше (ТЗ §14.2: 300 — зомби доедают его после растения). */
  potHp?: number;
  /** HP кувшинки в Бассейне (ТЗ §14.2: 300). */
  lilyHp?: number;
}

export type PlaceCheckResult =
  | "ok"
  | "blocked"
  | "wrong-cell"
  | "needs-lily"
  | "needs-pot"
  | "no-target";

export function checkPlacement(
  plantId: string,
  cell: CellState,
  loc: LocationId,
  row: number,
  enabledRows?: number[]
): PlaceCheckResult {
  const def = PLANTS[plantId];
  if (!def) return "blocked";
  if (enabledRows && enabledRows.length > 0 && !enabledRows.includes(row)) return "wrong-cell";
  if ((cell.craterT ?? 0) > 0) return "blocked";
  const terrain = cellTerrain(loc, row);

  if (def.upgradeOf) {
    if (cell.grave) return "blocked";
    if (plantId === "cattail") {
      return terrain === "water" && cell.lily && !cell.plantId ? "ok" : "blocked";
    }
    if (!cell.plantId) return "no-target";
    const cur = PLANTS[cell.plantId];
    if (cur.id === def.id) return "blocked";
    const base = cur.upgradeOf ?? cur.id;
    return def.upgradeOf === base ? "ok" : "blocked";
  }

  switch (def.kind) {
    case "pot":
      return terrain !== "roof" ? "wrong-cell" : cell.pot || cell.plantId ? "blocked" : "ok";
    case "lily":
      return terrain !== "water" ? "wrong-cell" : cell.lily || cell.plantId ? "blocked" : "ok";
    case "coffee":
      return cell.plantId ? "ok" : "no-target";
    case "pumpkin":
      return cell.armor > 0 || !cell.plantId ? "blocked" : "ok";
    case "instant":
      if (plantId === "grave_buster") return cell.grave ? "ok" : "wrong-cell";
      if (cell.grave) return "blocked";
      break;
  }

  if (cell.grave) return "blocked";
  if (def.kind === "kelp") {
    if (terrain !== "water") return "wrong-cell";
  } else if (terrain === "water") {
    if (cell.plantId) return "blocked";
    if (!cell.lily && !def.water) return "needs-lily";
  } else if (terrain === "roof") {
    if (cell.plantId || !cell.pot) return "needs-pot";
  }

  return cell.plantId ? "blocked" : "ok";
}

export function canShootStraightOnRoof(loc: LocationId, plantCol: number, targetCol: number): boolean {
  return loc !== "roof" || plantCol >= 4 || targetCol <= 4;
}
