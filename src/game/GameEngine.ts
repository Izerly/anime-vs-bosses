import { PLANTS, type PlantDef } from "../config/plants";
import { ZOMBIES, type ZombieDef } from "../config/zombies";
import {
  LEVELS,
  LOCATIONS,
  buildSurvival,
  getUnlockedPlants,
  uniqueZombiesFromLevel,
  type LevelDef,
  type LocationId,
  type WaveDef,
} from "../config/levels";
import { GAME_CONSTANTS, START_CD_RATIO } from "../config/constants";
import {
  MAX_RAW_DT_SEC,
  MAX_STEP_SEC,
  PVZ,
  TIMINGS,
  flagBannerSec,
  secPerCellForVelX,
  zombieSpeedPxPerSec,
} from "../config/timings";
import { createTracker, shouldTriggerNextWave, type ActiveWaveTracker } from "./WaveController";
import { RoundFlow, type RoundPhase } from "./RoundFlow";
import { SeedChooserOverlay } from "./SeedChooser";
import { RigRenderer, armorStage } from "./RigRenderer";
import { AssetLoader } from "../assets/AssetLoader";
import { sound } from "../audio/SoundManager";
import {
  CANVAS_H,
  CANVAS_W,
  GRID_COLS,
  type CellState,
  type GridGeometry,
  canShootStraightOnRoof,
  cellCenterX,
  checkPlacement,
  getGridGeometry,
  isSleeping,
  roofRowAt,
  roofSlopeOffsetY,
  rowFootY,
} from "./grid";

const PULT_ARM: Record<string, string> = {
  cabbage_pult: "cabbage_arm",
  kernel_pult: "kernel_arm",
  melon_pult: "melon_arm",
  winter_melon: "winter_arm",
};

interface PlantInstance {
  id: string;
  def: PlantDef;
  r: number;
  c: number;
  hp: number;
  maxHp: number;
  t: number;
  phase: number;
  state: string;
  stateT: number;
  stun: number;
  chew: number;
  recoil: number;
  armed?: boolean;
  grown?: boolean;
  hidden?: boolean;
  /** Таймер кадра укуса Пса (meme_dog_bite), сек. */
  biteT?: number;
}

interface GridCell extends CellState {
  plant: PlantInstance | null;
  armorMax: number;
}

interface ZombieInstance {
  uid: number;
  def: ZombieDef;
  r: number;
  x: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  slow: number;
  freeze: number;
  butter: number;
  hypno: boolean;
  state: string;
  stateT: number;
  eatR: number;
  eatC: number;
  shakeT: number;
  healT: number;
  colaT: number;
  colaDone: boolean;
  sled: boolean;
  phase: number;
  flash: number;
  armLost?: boolean;
  headLost?: boolean;
  eatSoundT?: number;
  eatAlt?: boolean;
  inWater?: boolean;
  walkPhase?: number;
  mowedVx?: number;
  mowedVy?: number;
  mowedOffsetY?: number;
  mowedRot?: number;
  /** Секунд на клетку (4.7–5.5) из декодированного mVelX 0.23–0.37. */
  secPerCell: number;
}

interface Projectile {
  x: number;
  y: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  dmg: number;
  r: number;
  kind: "pea" | "snow" | "fire" | "star" | "lob" | "homing" | "snowball";
  t: number;
  dur: number;
  area?: number;
  freeze?: number;
  slow?: number;
  butter?: number;
  target?: ZombieInstance | null;
  pierce: boolean;
  aoe: boolean;
  dead?: boolean;
}

interface SunOrb {
  x: number;
  y: number;
  ty: number;
  value: number;
  life: number;
  collecting?: boolean;
  dead?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  life: number;
  color: string;
}

interface DebrisItem {
  sprite: string;
  x: number;
  y: number;
  groundY: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  life: number;
  max: number;
  bounced: boolean;
}

interface SeedSlot {
  id: string;
  cd: number;
  cdMax: number;
}

export interface GameCallbacks {
  onExit: () => void;
  onWin?: (levelId: number) => void;
  onNext?: (levelId: number) => void;
}

export interface GameEngineOptions {
  /** Пропустить предстартовый цикл (?skipIntro=1, e2e). */
  skipIntro?: boolean;
  /** Показать экран выбора колоды в фазе seed_choose. */
  seedChoice?: boolean;
  maxSlots?: number;
  unlocked?: string[];
}

export class GameEngine {
  private ctx: CanvasRenderingContext2D;
  private assets: AssetLoader;
  private rig: RigRenderer;
  private level: LevelDef;
  private loc: LocationId;
  private geom: GridGeometry;
  private cb: GameCallbacks;
  private grid: GridCell[][] = [];
  private plants: PlantInstance[] = [];
  private zombies: ZombieInstance[] = [];
  private projs: Projectile[] = [];
  private suns: SunOrb[] = [];
  private parts: Particle[] = [];
  private debris: DebrisItem[] = [];
  private texts: FloatingText[] = [];
  private screenShake = 0;
  private mowers: boolean[] = [];
  private mowerX: number[] = [];
  private mowerActive: boolean[] = [];
  private seeds: (SeedSlot | null)[] = [];
  private unlocked: string[] = [];

  public sun = 0;
  public time = 0;
  private waveIdx = 0;
  public state: "play" | "won" | "lost" = "play";
  private stateT = 0;
  private selected: string | null = null;
  private shovelActive = false;
  private mouse = { x: -1000, y: -1000 };
  private uid = 1;
  public paused = false;
  private speedMul = 1;
  private skyT: number = TIMINGS.sun.skyFirstSec;
  private fogClearT = 0;
  private score = 0;
  private flagsCompleted = 0;
  private message = "";
  private messageT = 0;
  private raf = 0;
  private last = 0;
  private ballCd = 0;
  private whackCd = 0;
  private beltT = 0;
  private bgCanvas: HTMLCanvasElement;
  private enabledRows: number[] = [];
  private waveTracker: ActiveWaveTracker | null = null;
  private pendingFlagWave: WaveDef | null = null;
  private pendingFlagT = 0;
  private skySunsCount = 0;
  private sunBankFlash = 0;
  private endButtons: { again: [number, number, number, number]; next: [number, number, number, number] } | null = null;
  private flow: RoundFlow;
  private uiTime = 0;
  private chooser: SeedChooserOverlay | null = null;
  private readonly needSeedChoice: boolean;

  constructor(
    canvas: HTMLCanvasElement,
    assets: AssetLoader,
    levelId: number,
    cb: GameCallbacks,
    customDeck?: string[],
    survivalLoc: LocationId = "pool",
    opts: GameEngineOptions = {}
  ) {
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.assets = assets;
    this.rig = new RigRenderer(assets);
    this.cb = cb;
    this.flow = new RoundFlow({ skipIntro: opts.skipIntro });
    this.level = levelId === 41 ? buildSurvival(survivalLoc) : LEVELS[Math.max(0, Math.min(39, levelId - 1))];
    this.loc = this.level.loc;
    this.geom = getGridGeometry(this.loc);
    this.enabledRows = this.level.enabledRows && this.level.enabledRows.length > 0 ? this.level.enabledRows : Array.from({ length: this.geom.rows }, (_, i) => i);

    this.bgCanvas = document.createElement("canvas");
    this.bgCanvas.width = CANVAS_W;
    this.bgCanvas.height = CANVAS_H;
    const bgCtx = this.bgCanvas.getContext("2d");
    if (bgCtx) {
      this.assets.drawStage(bgCtx, LOCATIONS[this.loc].bg, CANVAS_W, CANVAS_H);
    }

    this.sun = this.level.sun;
    this.unlocked = opts.unlocked ?? (levelId === 41 ? getUnlockedPlants(41) : getUnlockedPlants(this.level.id));
    // Original PvZ Roof has NO lawn mowers
    this.mowers = new Array(this.geom.rows).fill(this.loc !== "roof");
    for (let r = 0; r < this.geom.rows; r++) if (!this.enabledRows.includes(r)) this.mowers[r] = false;
    this.mowerActive = new Array(this.geom.rows).fill(false);
    this.mowerX = new Array(this.geom.rows).fill(this.geom.gridX - 54);

    for (let r = 0; r < this.geom.rows; r++) {
      this.grid[r] = [];
      for (let c = 0; c < GRID_COLS; c++) {
        const hasPot = this.loc === "roof" && c < 3;
        this.grid[r][c] = {
          pot: hasPot,
          potHp: hasPot ? TIMINGS.defense.potHp : 0,
          lily: false,
          lilyHp: 0,
          plantId: null,
          armor: 0,
          grave: false,
          plant: null,
          armorMax: 0,
        };
      }
    }

    if (this.loc === "night") {
      for (const [r, c] of [[1, 7], [3, 8], [0, 8], [4, 7]]) {
        this.grid[r][c].grave = true;
      }
    }

    const mg = this.level.minigame;
    const isBelt = this.level.conveyor || mg === "conveyor" || mg === "artillery";
    const maxSlots = Math.max(1, Math.min(9, opts.maxSlots ?? this.level.maxSlots ?? 9));
    this.needSeedChoice = !!opts.seedChoice && !isBelt && mg !== "bowling" && mg !== "whack";
    this.seeds = new Array(isBelt ? 9 : maxSlots).fill(null);

    if (mg !== "bowling" && mg !== "whack") {
      if (isBelt) {
        this.beltT = 0.2;
        this.fillBelt(this.conveyorPool(), true);
      } else if (customDeck && customDeck.length > 0) {
        this.seeds = customDeck.slice(0, maxSlots).map((id) => ({ id, cd: 0, cdMax: 0 }));
      } else if (this.needSeedChoice) {
        // Колоду выберет игрок в фазе seed_choose (SeedChooserOverlay)
        this.seeds = new Array(maxSlots).fill(null);
      } else {
        const essential = [this.loc === "night" ? "sun_shroom" : "sunflower"];
        if (this.loc === "roof") essential.push("flower_pot");
        if (this.loc === "pool") essential.push("lily_pad");
        const rest = this.unlocked.filter((id) => !essential.includes(id));
        const deck = [
          ...essential.filter((id) => this.unlocked.includes(id)),
          ...rest.slice(Math.max(0, rest.length - (maxSlots - essential.length))),
        ].slice(0, maxSlots);
        this.seeds = deck.map((id) => ({ id, cd: 0, cdMax: 0 }));
      }
    }
    this.applyStartCd();

    this.message = `Уровень ${this.level.id}: ${this.level.title}`;
    this.messageT = 2.6;
    this.last = performance.now();
    this.loop = this.loop.bind(this);
  }

  /** Классический PvZ: тяжёлые карты стартуют уровень с частичной перезарядкой (cd × 0.65). */
  private applyStartCd(): void {
    for (const slot of this.seeds) {
      if (!slot) continue;
      const ratio = START_CD_RATIO[slot.id];
      if (ratio !== undefined) {
        const cd = Math.round(PLANTS[slot.id].cd * ratio * 10) / 10;
        slot.cd = cd;
        slot.cdMax = cd;
      }
    }
  }

  private applyChosenDeck(deck: string[]): void {
    const maxSlots = Math.max(1, this.seeds.length);
    this.seeds = deck.slice(0, maxSlots).map((id) => ({ id, cd: 0, cdMax: 0 }));
    this.applyStartCd();
  }

  private openChooser(): void {
    if (this.chooser) return;
    this.chooser = new SeedChooserOverlay(
      this.unlocked,
      this.loc,
      this.level.id === 41 ? this.level.title : `Уровень ${this.level.id}. ${this.level.title}`,
      this.seeds.length,
      (deck) => {
        this.applyChosenDeck(deck);
        this.chooser = null;
        this.flow.confirmSeedChoose();
      },
      () => {
        this.chooser = null;
        this.cb.onExit();
      },
      this.level.waves,
      this.level.fog
    );
  }

  private onFlowPhase(prev: RoundPhase, phase: RoundPhase): void {
    if (prev === phase) return;
    if (phase === "seed_choose") {
      if (this.needSeedChoice) this.openChooser();
      else this.flow.skipSeedChoose();
    } else if (phase === "ready_set_plant") {
      sound.readySetPlant();
    }
  }

  public get roundPhase(): RoundPhase {
    return this.flow.phase;
  }

  public start(): void {
    this.raf = requestAnimationFrame(this.loop);
  }

  public stop(): void {
    cancelAnimationFrame(this.raf);
    if (this.chooser) {
      this.chooser.destroy();
      this.chooser = null;
    }
  }

  private conveyorPool(): string[] {
    if (this.level.minigame === "artillery") {
      return ["cabbage_pult", "kernel_pult", "cabbage_pult", "melon_pult", "kernel_pult", "winter_melon"];
    }
    return this.loc === "roof" ? [...new Set([...this.unlocked, "flower_pot"])] : [...this.unlocked];
  }

  private fillBelt(pool: string[], fillAll = false): void {
    for (let i = 0; i < this.seeds.length; i++) {
      if (!this.seeds[i]) {
        this.seeds[i] = { id: pool[Math.floor(Math.random() * pool.length)], cd: 0, cdMax: 0 };
        if (!fillAll) return;
      }
    }
  }

  private colAt(x: number): number {
    return Math.floor((x - this.geom.gridX) / this.geom.cellW);
  }

  private rowAt(y: number, x = this.geom.gridX + this.geom.gridW * 0.7): number {
    return roofRowAt(this.loc, x, y, this.geom);
  }

  private cardStartX(): number {
    return 152;
  }

  private cardWidth(): number {
    const n = Math.max(1, this.seeds.length);
    return Math.min(92, 920 / n);
  }

  public pointer(x: number, y: number, down: boolean, button = 0): void {
    this.mouse.x = x;
    this.mouse.y = y;
    if (!down || this.state !== "play" || this.flow.phase !== "play") return;
    sound.resume();

    if (button === 2) {
      this.selected = null;
      this.shovelActive = false;
      return;
    }

    // Top-right HUD controls: Speed (1152..1278), Sound (1290..1416), Menu (1428..1578)
    if (y >= 16 && y <= 66) {
      if (x >= 1152 && x <= 1278) {
        this.speedMul = this.speedMul === 1 ? 2 : 1;
        sound.sun();
        return;
      }
      if (x >= 1290 && x <= 1416) {
        sound.muted = !sound.muted;
        if (!sound.muted) sound.sun();
        return;
      }
      if (x >= 1428 && x <= 1578) {
        this.cb.onExit();
        return;
      }
    }

    // Collect sun orbs
    for (const s of this.suns) {
      if (!s.dead && Math.hypot(s.x - x, s.y - y) < 52) {
        s.life = -1;
        s.dead = true;
        this.sun += s.value;
        this.sunBankFlash = 0.25;
        sound.sun();
        this.float(s.x, s.y - 16, `+${s.value}`, "#FFD54F");
        return;
      }
    }

    const mg = this.level.minigame;
    if (mg === "bowling") {
      this.throwBall(y);
      return;
    }
    if (mg === "whack") {
      this.whack(x, y);
      return;
    }

    // Shovel button right next to seed bank (x=1030..1122, y=16..114)
    if (x >= 1030 && x <= 1122 && y >= 16 && y <= 114) {
      this.shovelActive = !this.shovelActive;
      this.selected = null;
      sound.plant();
      return;
    }

    // Seed cards bar
    if (y <= 136) {
      const cw = this.cardWidth();
      const sx = this.cardStartX();
      for (let i = 0; i < this.seeds.length; i++) {
        const cx = sx + i * cw;
        if (x >= cx && x <= cx + cw - 6) {
          const slot = this.seeds[i];
          if (slot && slot.cd <= 0) {
            this.shovelActive = false;
            this.selected = this.selected === slot.id ? null : slot.id;
            sound.plant();
          } else if (!slot) {
            this.selected = null;
          }
          return;
        }
      }
      return;
    }

    const r = this.rowAt(y, x);
    const c = this.colAt(x);
    if (r < 0 || r >= this.geom.rows || c < 0 || c >= GRID_COLS) return;
    if (!this.shovelActive && this.selected && !this.enabledRows.includes(r)) {
      this.float(cellCenterX(this.geom, c), rowFootY(this.geom, r) - 40, "Ряд закрыт сугробом", "#FF8A80");
      return;
    }

    if (this.shovelActive) {
      this.tryDig(r, c);
      return;
    }
    if (!this.selected) return;
    this.tryPlace(this.selected, r, c);
  }

  private tryDig(r: number, c: number): void {
    const cell = this.grid[r][c];
    if (cell.plant) {
      cell.plant.hp = 0;
      cell.plant = null;
      cell.plantId = null;
      this.shovelActive = false;
      sound.plant();
      this.burst(cellCenterX(this.geom, c), rowFootY(this.geom, r) - 24, "#C5E1A5", 10);
      return;
    }
    if (cell.lily) {
      cell.lily = false;
      cell.lilyHp = 0;
      this.shovelActive = false;
      sound.plantWater();
      return;
    }
    if (cell.pot) {
      cell.pot = false;
      cell.potHp = 0;
      this.shovelActive = false;
      sound.plant();
    }
  }

  private throwBall(y: number): void {
    if (this.ballCd > 0) return;
    const r = this.rowAt(y);
    if (r < 0 || r >= this.geom.rows) return;
    this.ballCd = 3.0;
    this.projs.push({
      x: this.geom.gridX - 20,
      y: rowFootY(this.geom, r) - 36,
      sx: 0,
      sy: 0,
      tx: 0,
      ty: 0,
      vx: 520,
      vy: 0,
      dmg: 9999,
      r,
      kind: "pea",
      t: 0,
      dur: 99,
      pierce: true,
      aoe: false,
    });
    sound.mower();
  }

  private whack(x: number, y: number): void {
    if (this.whackCd > 0) return;
    for (const z of this.zombies) {
      if (!this.isZombieAlive(z)) continue;
      const zy = rowFootY(this.geom, z.r) - 48;
      if (Math.abs(z.x - x) < 68 && Math.abs(zy - y) < this.geom.cellH * 0.55) {
        this.whackCd = 0.4;
        this.damageZombie(z, 400, false);
        this.burst(z.x, zy, "#FFFFFF", 10);
        sound.chomp();
        return;
      }
    }
  }

  private tryPlace(plantId: string, r: number, c: number): void {
    const def = PLANTS[plantId];
    const cell = this.grid[r][c];
    cell.plantId = cell.plant?.id ?? null;
    const check = checkPlacement(plantId, cell, this.loc, r, this.enabledRows);
    const px = cellCenterX(this.geom, c);
    const py = rowFootY(this.geom, r) - 36;

    if (check !== "ok") {
      const msgs: Record<string, string> = {
        "needs-pot": "Нужен цветочный горшок",
        "needs-lily": "Нужна кувшинка",
        "wrong-cell": "Сюда нельзя сажать",
        blocked: "Клетка занята",
        "no-target": "Нужна цель",
      };
      this.float(px, py, msgs[check] ?? "", "#FF8A80");
      return;
    }

    const slot = this.seeds.find((s) => s && s.id === plantId);
    if (!slot || slot.cd > 0) return;
    const isBelt = this.level.conveyor || this.level.minigame === "conveyor" || this.level.minigame === "artillery";
    if (!isBelt && this.sun < def.cost) {
      this.float(px, py, "Мало солнца", "#FF8A80");
      return;
    }

    if (def.kind === "pot") {
      cell.pot = true;
      cell.potHp = TIMINGS.defense.potHp;
      this.consume(slot, def);
      this.selected = null;
      sound.plant();
      return;
    }
    if (def.kind === "lily") {
      cell.lily = true;
      cell.lilyHp = TIMINGS.defense.lilyHp;
      this.consume(slot, def);
      this.selected = null;
      sound.plantWater();
      return;
    }
    if (def.kind === "coffee") {
      if (cell.plant && isSleeping(cell.plant.def, this.loc)) {
        cell.plant.hidden = false;
        cell.plant.def = { ...cell.plant.def, mushroom: false };
        cell.plant.state = "awake";
        this.consume(slot, def);
        this.selected = null;
        sound.sun();
      }
      return;
    }
    if (def.kind === "pumpkin") {
      cell.armor = def.hp;
      cell.armorMax = def.hp;
      this.consume(slot, def);
      this.selected = null;
      sound.plant();
      return;
    }
    if (plantId === "grave_buster") {
      cell.grave = false;
      this.consume(slot, def);
      this.selected = null;
      sound.plant();
      this.sun += 25;
      this.float(px, py, "+25", "#FFD54F");
      return;
    }
    if (def.upgradeOf) {
      if (plantId === "cattail") {
        cell.plant = this.newPlant("cattail", r, c);
        cell.plantId = "cattail";
        this.plants.push(cell.plant);
        this.consume(slot, def);
        this.selected = null;
        sound.plantWater();
        return;
      }
      if (cell.plant) {
        const old = cell.plant;
        const next = this.newPlant(plantId, r, c);
        next.hp = old.hp;
        next.t = old.t;
        cell.plant = next;
        cell.plantId = next.id;
        const idx = this.plants.indexOf(old);
        if (idx >= 0) this.plants[idx] = next;
        this.consume(slot, def);
        this.selected = null;
        sound.plant();
      }
      return;
    }

    const created = this.newPlant(plantId, r, c);
    cell.plant = created;
    cell.plantId = created.id;
    this.plants.push(created);
    this.consume(slot, def);
    this.selected = null;
    if (this.loc === "pool" && [2, 3].includes(r)) sound.plantWater();
    else sound.plant();
    this.burst(px, rowFootY(this.geom, r) - 6, "#C8E6C9", 6, 80);

    if (plantId === "blover") {
      this.fogClearT = TIMINGS.plants.bloverFogSec;
      this.burst(px, py, "#E1F5FE", 22);
    }
    if (plantId === "ice_shroom") {
      this.freezeAll(TIMINGS.zombie.freezeSec, TIMINGS.zombie.freezeSlowSec);
      sound.freeze();
      cell.plant = null;
      cell.plantId = null;
      created.hp = 0;
    }
  }

  private consume(slot: SeedSlot, def: PlantDef): void {
    const isBelt = this.level.conveyor || this.level.minigame === "conveyor" || this.level.minigame === "artillery";
    if (!isBelt) {
      this.sun -= def.cost;
      slot.cd = slot.cdMax = def.cd;
    } else {
      const idx = this.seeds.indexOf(slot);
      if (idx >= 0) this.seeds[idx] = null;
    }
  }

  private newPlant(id: string, r: number, c: number): PlantInstance {
    const def = PLANTS[id];
    return {
      id,
      def,
      r,
      c,
      hp: def.hp,
      maxHp: def.hp,
      t: Math.random() * 0.4,
      phase: Math.random() * 6,
      state: "idle",
      stateT: 0,
      stun: 0,
      chew: 0,
      recoil: 0,
    };
  }

  private float(x: number, y: number, text: string, color: string): void {
    this.texts.push({ x, y, text, life: 1.1, color });
  }

  private burst(x: number, y: number, color: string, count: number, spdMax = 150): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = Math.random() * spdMax + 35;
      this.parts.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        life: 0.55 + Math.random() * 0.4,
        max: 1,
        color,
        size: 4 + Math.random() * 5,
      });
    }
  }

  private isZombieAlive(z: ZombieInstance): boolean {
    return z.state !== "dying" && z.state !== "mowed";
  }

  /** Есть ли что грызть: Тыква → растение → кувшинка → горшок (ТЗ §14.2). */
  private cellHasFood(cell: GridCell): boolean {
    return (
      !!cell.plant ||
      cell.armor > 0 ||
      (cell.lily && (cell.lilyHp ?? 0) > 0) ||
      (cell.pot && (cell.potHp ?? 0) > 0)
    );
  }

  private spawnDebris(
    sprite: string,
    x: number,
    y: number,
    groundY: number,
    vx: number,
    vy: number,
    vrot: number,
    size: number,
    life = 1.4
  ): void {
    this.debris.push({
      sprite,
      x,
      y,
      groundY,
      vx,
      vy,
      rot: (Math.random() - 0.5) * 0.4,
      vrot,
      size,
      life,
      max: life,
      bounced: false,
    });
  }

  private frontZombieAhead(r: number, x: number, maxRange = 99999): ZombieInstance | null {
    let best: ZombieInstance | null = null;
    for (const z of this.zombies) {
      if (!this.isZombieAlive(z) || z.r !== r || z.hypno || z.x < x - 12 || z.x - x > maxRange) continue;
      if (!best || z.x < best.x) best = z;
    }
    return best;
  }

  private spawnZombie(id: string, r: number): ZombieInstance {
    const def = ZOMBIES[id];
    const scale = def.scale ?? 1;
    const z: ZombieInstance = {
      uid: this.uid++,
      def,
      r: Math.max(0, Math.min(this.geom.rows - 1, r)),
      x: CANVAS_W + 45 * scale,
      hp: def.hp,
      maxHp: def.hp,
      armor: def.armor,
      maxArmor: def.armor,
      slow: 0,
      freeze: 0,
      butter: 0,
      hypno: false,
      state: "walk",
      stateT: 0,
      eatR: r,
      eatC: -1,
      shakeT: 2.5,
      healT: 5,
      colaT: def.id === "boss_cola" ? TIMINGS.cola.shakeSec : 0,
      colaDone: false,
      sled: def.id === "boss_snow_sled",
      phase: Math.random() * 6,
      flash: 0,
      secPerCell: secPerCellForVelX(PVZ.zombie.velXMin + Math.random() * (PVZ.zombie.velXMax - PVZ.zombie.velXMin)),
    };
    this.zombies.push(z);
    return z;
  }

  private freezeAll(dur: number, slowSec = 0): void {
    for (const z of this.zombies) {
      if (this.isZombieAlive(z) && !z.hypno) {
        z.freeze = dur;
        if (slowSec > 0) z.slow = Math.max(z.slow, slowSec);
      }
    }
  }

  private damageZombie(
    z: ZombieInstance,
    dmg: number,
    pierceShield: boolean,
    friendlyFire = false,
    applySlow = false,
    applyFreeze = 0,
    instantKill = false,
    slowSec: number = TIMINGS.zombie.slowSec
  ): void {
    if (!this.isZombieAlive(z)) return;
    if (z.hypno && !friendlyFire) return;
    let rem = dmg;
    const sc = z.def.scale ?? 1;
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);

    if (z.def.shield && z.armor > 0 && !pierceShield && !friendlyFire) {
      const taken = Math.min(z.armor, rem);
      z.armor -= taken;
      if (z.armor <= 0) {
        this.spawnDebris("debris_tray", z.x - 18 * sc, fy - 62 * sc, fy - 4, -55, -160, -5.5, 62 * sc, 1.45);
        this.burst(z.x, fy - 48, "#B0BEC5", 12);
        sound.clang();
      }
      z.flash = 0.1;
      return;
    }

    if (z.armor > 0 && !friendlyFire) {
      const taken = Math.min(z.armor, rem);
      z.armor -= taken;
      rem -= taken;
      if (z.def.id === "boss_sushki") {
        this.burst(z.x, fy - 70, "#E0A44B", z.armor <= 0 ? 18 : 5, 130);
        if (z.armor <= 0) sound.sushki();
      } else if (z.armor <= 0) {
        if (z.def.id === "boss_bucket_pot") {
          this.spawnDebris("debris_pot", z.x, fy - 115 * sc, fy - 4, 48, -195, 6.2, 58 * sc, 1.45);
          sound.clang();
        } else if (z.def.id === "boss_tray_shield") {
          this.spawnDebris("debris_tray", z.x - 18 * sc, fy - 62 * sc, fy - 4, -55, -160, -5.5, 62 * sc, 1.45);
          sound.clang();
        }
      }
    }

    if (rem > 0) z.hp -= rem;
    if (applySlow && z.hp > 0) z.slow = Math.max(z.slow, slowSec);
    if (applyFreeze > 0 && z.hp > 0) z.freeze = Math.max(z.freeze, applyFreeze);
    z.flash = 0.1;

    if (!z.armLost && z.hp > 0 && z.hp <= z.maxHp * TIMINGS.zombie.armDropHpRatio && !z.def.smash) {
      z.armLost = true;
      this.spawnDebris("zombie_arm", z.x - 28 * sc, fy - 76 * sc, fy - 6, -42, -140, -4.8, 62 * sc, 1.4);
      sound.limbDrop();
    }

    if (z.hp <= 0) {
      if (instantKill) {
        this.killZombie(z);
      } else {
        this.startZombieDying(z);
      }
    }
  }

  private startZombieDying(z: ZombieInstance): void {
    if (!this.isZombieAlive(z)) return;
    const sc = z.def.scale ?? 1;
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
    z.state = "dying";
    z.stateT = TIMINGS.zombie.dyingSec;
    z.headLost = true;
    this.spawnDebris("zombie_head", z.x, fy - 110 * sc, fy - 8, 68, -235, 7.2, 68 * sc, 1.55);
    sound.limbDrop();
  }

  private mowZombie(z: ZombieInstance): void {
    if (!this.isZombieAlive(z)) return;
    const sc = z.def.scale ?? 1;
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
    if (!z.armLost && !z.def.smash) {
      z.armLost = true;
      this.spawnDebris("zombie_arm", z.x - 24 * sc, fy - 74 * sc, fy - 6, -70, -180, -6.5, 60 * sc, 1.3);
    }
    if (!z.headLost) {
      z.headLost = true;
      this.spawnDebris("zombie_head", z.x, fy - 108 * sc, fy - 8, 120, -270, 9.0, 68 * sc, 1.45);
    }
    if (z.armor > 0 && z.def.id === "boss_bucket_pot") {
      z.armor = 0;
      this.spawnDebris("debris_pot", z.x, fy - 115 * sc, fy - 4, 95, -240, 8.0, 56 * sc, 1.4);
    }
    z.state = "mowed";
    z.stateT = 0.5;
    z.mowedVx = 280 + Math.random() * 140;
    z.mowedVy = -260;
    z.mowedOffsetY = 0;
    z.mowedRot = 0;
    this.burst(z.x, fy - 42, "#FFFFFF", 12, 180);
    sound.chomp(true);
  }

  private killZombie(z: ZombieInstance): void {
    const idx = this.zombies.indexOf(z);
    if (idx >= 0) this.zombies.splice(idx, 1);
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
    this.burst(z.x, fy - 36, "#9BE7FF", 10, 110);
  }

  private loop(now: number): void {
    const rawDt = Math.min(MAX_RAW_DT_SEC, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    if (!this.paused && this.state === "play") {
      if (this.flow.phase !== "play") {
        // Предстартовый цикл (ТЗ §8.1): панорама → выбор колоды → проезд → НА СТАРТ/ВНИМАНИЕ/САЖАЙ
        this.uiTime += rawDt;
        const prev = this.flow.phase;
        const phase = this.flow.update(rawDt);
        this.onFlowPhase(prev, phase);
      } else {
        // Суб-шаги ≤25 мс: при 2x и просадках dt пули/косилки не пролетают сквозь хитбоксы.
        let remaining = rawDt * this.speedMul;
        while (remaining > 1e-6 && this.state === "play" && this.flow.phase === "play") {
          const step = Math.min(MAX_STEP_SEC, remaining);
          this.uiTime += step;
          this.update(step);
          remaining -= step;
        }
      }
    } else if (this.state !== "play") {
      this.stateT += rawDt;
      this.uiTime += rawDt;
    }
    this.render();
    this.raf = requestAnimationFrame(this.loop);
  }

  private update(dt: number): void {
    this.time += dt;
    if (this.messageT > 0) this.messageT -= dt;
    this.ballCd = Math.max(0, this.ballCd - dt);
    this.whackCd = Math.max(0, this.whackCd - dt);
    this.fogClearT = Math.max(0, this.fogClearT - dt);

    for (const s of this.seeds) {
      if (s && s.cd > 0) s.cd = Math.max(0, s.cd - dt);
    }

    const isBelt = this.level.conveyor || this.level.minigame === "conveyor" || this.level.minigame === "artillery";
    if (isBelt) {
      this.beltT -= dt;
      if (this.beltT <= 0) {
        this.beltT = 3.2;
        this.fillBelt(this.conveyorPool(), false);
      }
    }

    if (!LOCATIONS[this.loc].night) {
      this.skyT -= dt;
      if (this.skyT <= 0) {
        this.skySunsCount++;
        this.skyT = Math.min(TIMINGS.sun.skyMaxSec, TIMINGS.sun.skyBaseSec + this.skySunsCount * TIMINGS.sun.skyStepSec);
        const sx = this.geom.gridX + 60 + Math.random() * (this.geom.gridW - 120);
        const ty = this.geom.gridY + 70 + Math.random() * (this.geom.gridH - 140);
        this.suns.push({ x: sx, y: -30, ty, value: TIMINGS.sun.skyValue, life: TIMINGS.sun.skyLifetimeSec });
      }
    }

    for (const s of this.suns) {
      if (s.life <= 0) continue;
      if (s.y < s.ty) s.y = Math.min(s.ty, s.y + 88 * dt);
      else s.life -= dt;
      if (s.life < 0) s.dead = true;
    }
    this.suns = this.suns.filter((s) => s.life > 0);

    // --- Волновой контроллер: 60%-триггер + флаговые баннеры ---
    if (this.waveIdx === 0 && !this.waveTracker && this.level.waves.length > 0 && this.time >= this.level.waves[0].t) {
      this.spawnWave(0);
    }
    if (this.waveTracker) {
      this.waveTracker.elapsed += dt;
      const nextW = this.level.waves[this.waveIdx];
      if (nextW) {
        const check = shouldTriggerNextWave(this.waveTracker, this.zombies, nextW.flag);
        if (this.pendingFlagWave) {
          this.pendingFlagT -= dt;
          if (this.pendingFlagT <= 0) {
            this.pendingFlagWave = null;
            this.spawnWave(this.waveIdx);
          }
        } else if (check.trigger) {
          this.waveTracker.triggeredNext = true;
          if (nextW.flag) {
            this.pendingFlagWave = nextW;
            this.pendingFlagT = flagBannerSec();
            this.message = "ПРИБЛИЖАЕТСЯ БОЛЬШАЯ ВОЛНА ЗОМБИ!";
            this.messageT = flagBannerSec() + 0.3;
            sound.waveSiren();
          } else {
            this.spawnWave(this.waveIdx);
          }
        }
      }
    }
    // кратеры от Судьбогриба тают
    for (let r = 0; r < this.geom.rows; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const cell = this.grid[r][c];
        if (cell.craterT && cell.craterT > 0) cell.craterT = Math.max(0, cell.craterT - dt);
      }
    }
    this.sunBankFlash = Math.max(0, this.sunBankFlash - dt);

    this.updatePlants(dt);
    this.updateZombies(dt);
    this.updateProjectiles(dt);
    this.updateParticles(dt);
    this.screenShake = Math.max(0, this.screenShake - 28 * dt);

    // Move triggered mowers smoothly across the screen with snow/grass spray + knockback!
    for (let r = 0; r < this.geom.rows; r++) {
      if (this.mowerActive[r]) {
        this.mowerX[r] += 780 * dt;
        const mFy = rowFootY(this.geom, r) + roofSlopeOffsetY(this.loc, this.mowerX[r], this.geom, r);
        if (Math.random() < 0.7) {
          this.parts.push({
            x: this.mowerX[r] - 28,
            y: mFy - 12,
            vx: -110 - Math.random() * 70,
            vy: -40 - Math.random() * 60,
            life: 0.35,
            max: 0.35,
            color: this.loc === "pool" && [2, 3].includes(r) ? "#B3E5FC" : "#FFFFFF",
            size: 5 + Math.random() * 4,
          });
        }
        for (const z of [...this.zombies]) {
          if (this.isZombieAlive(z) && z.r === r && Math.abs(z.x - this.mowerX[r]) < 58) {
            this.mowZombie(z);
          }
        }
        if (this.mowerX[r] > CANVAS_W + 90) {
          this.mowerActive[r] = false;
        }
      }
    }

    if (this.waveIdx >= this.level.waves.length && !this.pendingFlagWave && this.zombies.every((z) => !this.isZombieAlive(z) || z.hypno) && this.time > 5) {
      this.state = "won";
      this.stateT = 0;
      sound.win();
      this.cb.onWin?.(this.level.id);
    }
  }

  private spawnWave(index: number): void {
    const wave = this.level.waves[index];
    if (!wave) return;
    const tracker = createTracker(index);
    const uids: number[] = [];
    for (const grp of wave.groups) {
      for (let k = 0; k < grp.n; k++) {
        const baseRow = grp.row !== undefined ? grp.row % this.geom.rows : this.enabledRows[Math.floor(Math.random() * this.enabledRows.length)];
        const r = this.enabledRows.includes(baseRow) ? baseRow : this.enabledRows[(index + k) % this.enabledRows.length];
        const z = this.spawnZombie(grp.z, r);
        z.x += k * 28 * (grp.gap ?? 1.3) + Math.random() * 24;
        uids.push(z.uid);
      }
    }
    tracker.trackedUids = new Set(uids);
    tracker.initialTotalHp = this.zombies.filter((z) => tracker.trackedUids.has(z.uid)).reduce((acc, z) => acc + z.hp + z.armor, 0);
    this.waveTracker = tracker;
    this.waveIdx = index + 1;

    if (wave.flag) {
      this.flagsCompleted++;
      this.message = "БОЛЬШАЯ ВОЛНА BOSS-ЗОМБИ!";
      this.messageT = flagBannerSec();
      if (this.loc === "pool") {
        for (const wr of [2, 3]) {
          const col = 5 + Math.floor(Math.random() * 3);
          const sx = cellCenterX(this.geom, col);
          const sy = rowFootY(this.geom, wr) - 20;
          const amb = this.spawnZombie("boss_pool_ducky", wr);
          amb.x = sx;
          this.burst(sx, sy, "#B3E5FC", 16, 170);
          this.float(sx, sy - 42, "ПЛЮХ!", "#81D4FA");
        }
        sound.plantWater();
      }
      if (this.loc === "night") {
        for (let r = 0; r < this.geom.rows; r++) {
          for (let c = 0; c < GRID_COLS; c++) {
            if (this.grid[r][c].grave) {
              const gx = cellCenterX(this.geom, c);
              const gy = rowFootY(this.geom, r) - 24;
              const amb = this.spawnZombie(Math.random() < 0.5 ? "boss_sushki" : "boss_basic", r);
              amb.x = gx;
              this.burst(gx, gy, "#E1F5FE", 12, 120);
            }
          }
        }
      }
    }
  }

  private updatePlants(dt: number): void {
    for (const p of this.plants) {
      if (p.hp <= 0) {
        const cell = this.grid[p.r][p.c];
        if (cell.plant === p) {
          cell.plant = null;
          cell.plantId = null;
        }
        continue;
      }
      p.t -= dt;
      p.stun = Math.max(0, p.stun - dt);
      p.recoil = Math.max(0, p.recoil - dt * 4);
      if (p.biteT !== undefined && p.biteT > 0) p.biteT = Math.max(0, p.biteT - dt);
      if (p.chew > 0) p.chew -= dt;
      if (p.state === "jump") {
        p.stateT -= dt;
        if (p.stateT <= 0) this.squashLand(p);
        continue;
      }
      if (isSleeping(p.def, this.loc)) {
        p.hidden = false;
        continue;
      }

      const def = p.def;
      const px = cellCenterX(this.geom, p.c);
      const fy = rowFootY(this.geom, p.r);

      switch (def.kind) {
        case "shooter":
        case "upgrade":
          this.updateShooter(p, def);
          break;
        case "sun": {
          const P = TIMINGS.plants;
          if (!p.armed) {
            p.armed = true;
            p.t = P.sunflowerFirstSec + Math.random() * (P.sunflowerFirstMaxSec - P.sunflowerFirstSec);
          }
          if (p.t <= 0) {
            p.t = def.interval ?? P.sunflowerIntervalSec;
            let val = def.sun ?? 25;
            if (p.id === "sun_shroom") {
              if (p.grown) val = 25;
              else {
                val = 15;
                p.grown = true;
              }
            }
            this.suns.push({
              x: px + (Math.random() - 0.5) * 44,
              y: fy - 52,
              ty: fy - 12,
              value: val,
              life: TIMINGS.sun.plantLifetimeSec,
            });
            this.burst(px, fy - 48, "#FFE082", 7, 70);
          }
          break;
        }
        case "fume": {
          const rangeCols = p.id === "gloom_shroom" ? 1 : 4;
          if (p.t <= 0) {
            if (p.id === "gloom_shroom") {
              let hit = false;
              for (const z of [...this.zombies]) {
                if (this.isZombieAlive(z) && !z.hypno && Math.abs(z.r - p.r) <= 1 && Math.abs(z.x - px) <= this.geom.cellW * 1.5) {
                  this.damageZombie(z, def.dmg ?? 20, false, true);
                  hit = true;
                }
              }
              if (hit) {
                p.t = def.interval ?? 1.9;
                this.burst(px, fy - 40, "#B388FF", 12);
              }
            } else {
              const maxX = px + rangeCols * this.geom.cellW;
              if (p.id === "puff_shroom") {
                const z = this.frontZombieAhead(p.r, px, 3 * this.geom.cellW);
                if (z) {
                  this.damageZombie(z, def.dmg ?? 20, false, false);
                  p.t = def.interval ?? 1.4;
                  p.recoil = 1;
                  sound.shoot();
                  this.burst(z.x - 10, fy - 42, "#CE93D8", 5);
                }
              } else {
                const list = this.zombies.filter((z) => this.isZombieAlive(z) && !z.hypno && z.r === p.r && z.x > px - 20 && z.x <= maxX);
                if (list.length) {
                  for (const z of list) this.damageZombie(z, def.dmg ?? 20, false, true);
                  p.t = def.interval ?? 1.5;
                  p.recoil = 1;
                  this.projs.push({
                    x: px + 24,
                    y: fy - 46,
                    sx: px,
                    sy: fy - 46,
                    tx: maxX,
                    ty: fy - 46,
                    vx: 320,
                    vy: 0,
                    dmg: 0,
                    r: p.r,
                    kind: "star",
                    t: 0,
                    dur: (rangeCols * this.geom.cellW) / 320,
                    pierce: true,
                    aoe: false,
                  });
                }
              }
            }
          }
          break;
        }
        case "lobbed": {
          if (p.t <= 0) {
            const z = this.validTarget(p);
            if (z) {
              p.t = def.interval ?? 2.9;
              p.recoil = 1;
              const isButter = p.id === "kernel_pult" && Math.random() < 0.28;
              const isMelon = p.id === "melon_pult" || p.id === "winter_melon";
              const dur = Math.max(0.6, (z.x - px) / 560 + 0.35);
              this.projs.push({
                x: px,
                y: fy - 54,
                sx: px,
                sy: fy - 54,
                tx: z.x + (isMelon ? 28 : 0),
                ty: rowFootY(this.geom, z.r) - 42,
                vx: 0,
                vy: 0,
                dmg: def.dmg ?? 40,
                r: p.r,
                kind: "lob",
                t: 0,
                dur,
                area: isMelon ? 0.9 * this.geom.cellW : 0,
                freeze: 0,
                slow: p.id === "winter_melon" ? TIMINGS.zombie.winterMelonSlowSec : 0,
                butter: isButter ? TIMINGS.zombie.butterSec : 0,
                target: isMelon ? null : z,
                pierce: true,
                aoe: isMelon,
              });
              sound.shoot();
            }
          }
          break;
        }
        case "chomper":
          this.updateChomper(p);
          break;
        case "instant": {
          if (p.id === "hypno_shroom") break;
          if (!p.armed) {
            p.armed = true;
            p.t = p.id === "jalapeno" ? TIMINGS.plants.jalapenoFuseSec : TIMINGS.plants.instantFuseSec;
          }
          if (p.t <= 0) {
            if (p.id === "jalapeno") {
              for (const z of [...this.zombies]) {
                if (this.isZombieAlive(z) && !z.hypno && z.r === p.r) this.damageZombie(z, def.dmg ?? 1800, true, true, false, 0, true);
              }
              this.screenShake = Math.max(this.screenShake, 8);
              this.burst(px, fy - 40, "#FF6D00", 34, 320);
              this.float(px, fy - 80, "ОСТРО!", "#FF5252");
              sound.explosion();
            } else if (p.id === "doom_shroom") {
              this.explodeArea(px, fy - 30, 2, 2, def.dmg ?? 1800, "#7C4DFF");
            } else if (p.id === "cherry_bomb") {
              this.explodeArea(px, fy - 30, 1, 1, def.dmg ?? 1800, "#FF5252");
            }
            p.hp = 0;
          }
          break;
        }
        case "mine": {
          if (!p.armed) {
            if (p.state !== "arming") {
              p.state = "arming";
              p.t = TIMINGS.plants.potatoMineArmSec;
            }
            if (p.t <= 0) {
              p.armed = true;
              this.burst(px, fy - 18, "#FFE082", 6, 70);
            }
            break;
          }
          for (const z of this.zombies) {
            if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && Math.abs(z.x - px) < 62) {
              this.explodeArea(px, fy - 30, 1, 1, 1800, "#FFB74D");
              p.hp = 0;
              break;
            }
          }
          break;
        }
        case "squash":
          for (const z of this.zombies) {
            if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && Math.abs(z.x - px) < this.geom.cellW * 0.72) {
              p.state = "jump";
              p.stateT = TIMINGS.zombie.squashJumpSec;
              break;
            }
          }
          break;
        case "kelp":
          for (const z of this.zombies) {
            if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && Math.abs(z.x - px) < this.geom.cellW * 0.6 && z.state !== "tangled") {
              z.state = "tangled";
              z.stateT = 3.5;
              p.hp = 0;
              this.burst(z.x, fy - 24, "#26A69A", 16);
              break;
            }
          }
          break;
        case "spike":
          if (p.t <= 0) {
            let hitSled = false;
            for (const z of this.zombies) {
              if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && Math.abs(z.x - px) < this.geom.cellW * 0.55 && z.sled) {
                z.sled = false;
                this.float(z.x, fy - 60, "Сани сломаны!", "#FFD54F");
                this.burst(z.x, fy - 20, "#B3E5FC", 14);
                this.damageZombie(z, 300, false, true);
                hitSled = true;
              }
            }
            if (hitSled) p.t = 0.5;
          }
          for (const z of [...this.zombies]) {
            if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && Math.abs(z.x - px) < this.geom.cellW * 0.5) {
              z.hp -= (def.dmg ?? 20) * dt;
              if (!z.armLost && z.hp > 0 && z.hp <= z.maxHp * TIMINGS.zombie.armDropHpRatio && !z.def.smash) {
                z.armLost = true;
                this.spawnDebris("zombie_arm", z.x - 24, fy - 72, fy - 6, -42, -140, -4.8, 60, 1.4);
                sound.limbDrop();
              }
              if (z.hp <= 0) this.startZombieDying(z);
            }
          }
          break;
        case "magnet":
          if (p.t <= 0) {
            const z = this.zombies.find(
              (m) =>
                this.isZombieAlive(m) &&
                !m.hypno &&
                m.r === p.r &&
                m.def.metal &&
                (m.armor > 0 || !m.colaDone || m.def.id === "boss_cola") &&
                m.x > px - 30 &&
                m.x < px + this.geom.cellW * 4
            );
            if (z) {
              const zFy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
              if (z.armor > 0) {
                z.armor = 0;
                if (z.def.id === "boss_bucket_pot") this.spawnDebris("debris_pot", z.x, zFy - 108, zFy, -60, -180, -7, 56, 1.4);
                if (z.def.id === "boss_tray_shield") this.spawnDebris("debris_tray", z.x - 16, zFy - 62, zFy, -60, -150, -6, 56, 1.4);
                this.float(z.x, zFy - 92, "Металл снят!", "#FFD54F");
                sound.clang();
              }
              if (z.def.id === "boss_cola") {
                z.colaDone = true;
                z.def = { ...z.def, metal: false };
              }
              this.burst(z.x, zFy - 64, "#90A4AE", 10);
              p.t = TIMINGS.plants.magnetCdSec;
              sound.sushki();
            }
          }
          break;
        case "marigold":
          if (p.t <= 0) {
            p.t =
              TIMINGS.plants.marigoldMinSec +
              Math.random() * (TIMINGS.plants.marigoldMaxSec - TIMINGS.plants.marigoldMinSec);
            this.score += 10;
            this.float(px, fy - 52, "+10 очков", "#FFD54F");
            sound.sun();
          }
          break;
      }
    }
    this.plants = this.plants.filter((p) => p.hp > 0);
  }

  private validTarget(p: PlantInstance): ZombieInstance | null {
    if (p.id === "cattail") return this.zombies.find((z) => this.isZombieAlive(z) && !z.hypno) ?? null;
    const z = this.frontZombieAhead(p.r, cellCenterX(this.geom, p.c) - 10);
    return z ?? null;
  }

  private updateShooter(p: PlantInstance, def: PlantDef): void {
    if (p.stun > 0) return;
    const px = cellCenterX(this.geom, p.c);
    const fy = rowFootY(this.geom, p.r);
    const note = def.note ?? "";

    if (note === "scared") {
      p.hidden = this.zombies.some((z) => this.isZombieAlive(z) && !z.hypno && z.r === p.r && z.x > px - 10 && z.x < px + 2 * this.geom.cellW);
      if (p.hidden) return;
    }
    if (p.t > 0) return;

    if (p.id === "cattail") {
      const z = this.zombies.find((m) => this.isZombieAlive(m) && !m.hypno);
      if (z) {
        p.t = def.interval ?? 1.5;
        p.recoil = 1;
        this.projs.push({
          x: px + 24,
          y: fy - 58,
          sx: 0,
          sy: 0,
          tx: 0,
          ty: 0,
          vx: 0,
          vy: 0,
          dmg: def.dmg ?? 20,
          r: p.r,
          kind: "homing",
          t: 0,
          dur: 99,
          target: z,
          pierce: false,
          aoe: false,
        });
        sound.shoot();
      }
      return;
    }

    const maxR = note === "range3" ? 3 * this.geom.cellW : 99999;
    const target = this.frontZombieAhead(p.r, px - 10, maxR);
    const threeHasTarget =
      note === "three" &&
      [-1, 0, 1].some(
        (dr) => p.r + dr >= 0 && p.r + dr < this.geom.rows && !!this.frontZombieAhead(p.r + dr, px - 10)
      );

    if (!target && !threeHasTarget) return;
    if (target && !canShootStraightOnRoof(this.loc, p.c, this.colAt(target.x)) && note !== "star" && note !== "split" && note !== "three" && note !== "range3") {
      return;
    }

    p.t = def.interval ?? 1.4;
    p.recoil = 1;
    const shots = def.shots ?? 1;
    const isSnow = p.id === "snow_pea";

    const fireRow = (row: number, dy: number, delay: number, dir = 1) => {
      const shootY = rowFootY(this.geom, row) - 62 + roofSlopeOffsetY(this.loc, px, this.geom, row) + dy;
      this.projs.push({
        x: px + 34 * dir,
        y: shootY,
        sx: px,
        sy: shootY,
        tx: 0,
        ty: 0,
        vx: 490 * dir,
        vy: 0,
        dmg: def.dmg ?? 20,
        r: row,
        kind: isSnow ? "snow" : "pea",
        t: -delay,
        dur: 99,
        pierce: false,
        aoe: false,
      });
    };

    if (note === "three") {
      for (const dr of [-1, 0, 1]) {
        const rr = p.r + dr;
        if (rr >= 0 && rr < this.geom.rows) fireRow(rr, 0, 0);
      }
    } else if (note === "split") {
      fireRow(p.r, 0, 0, 1);
      fireRow(p.r, -8, 0, -1);
      fireRow(p.r, 8, 0.08, -1);
    } else if (note === "star") {
      const dirs: [number, number][] = [[1, 0], [0.7, -0.7], [0.7, 0.7], [-0.7, -0.7], [-0.7, 0.7]];
      for (const [dx, dy] of dirs) {
        this.projs.push({
          x: px,
          y: fy - 52,
          sx: 0,
          sy: 0,
          tx: 0,
          ty: 0,
          vx: 420 * dx,
          vy: 420 * dy,
          dmg: def.dmg ?? 20,
          r: p.r,
          kind: "star",
          t: 0,
          dur: 1.2,
          pierce: false,
          aoe: false,
        });
      }
    } else {
      const shotGap = p.id === "gatling_pea" ? TIMINGS.plants.gatlingShotGapSec : TIMINGS.plants.repeaterShotGapSec;
      for (let i = 0; i < shots; i++) {
        fireRow(p.r, 0, i * shotGap);
      }
    }
    sound.shoot();
  }

  private updateChomper(p: PlantInstance): void {
    if (p.chew > 0) return;
    const px = cellCenterX(this.geom, p.c);
    const fy = rowFootY(this.geom, p.r);
    for (const z of this.zombies) {
      if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && z.x > px - 12 && z.x < px + this.geom.cellW * 1.25) {
        sound.bark();
        p.recoil = -0.8;
        p.biteT = TIMINGS.plants.chomperBiteSec;
        if (z.def.smash) {
          this.damageZombie(z, TIMINGS.plants.chomperGiantDmg, false, true);
          p.chew = TIMINGS.plants.chomperGiantChewSec;
          this.float(px, fy - 90, "ХРУСЬ!", "#FFD54F");
          this.burst(z.x, fy - 42, "#FFD54F", 10);
        } else {
          this.burst(z.x, fy - 42, "#FFFFFF", 14);
          this.killZombie(z);
          sound.chomp(true);
          p.chew = p.def.chewSec ?? TIMINGS.plants.chomperChewSec;
          this.float(px, fy - 90, "ЧАВК!", "#FF8A80");
        }
        break;
      }
    }
  }

  private squashLand(p: PlantInstance): void {
    const px = cellCenterX(this.geom, p.c);
    const fy = rowFootY(this.geom, p.r);
    for (const z of [...this.zombies]) {
      if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && Math.abs(z.x - px) < this.geom.cellW * 0.78) {
        this.damageZombie(z, p.def.dmg ?? 1800, false, true, false, 0, true);
      }
    }
    this.screenShake = Math.max(this.screenShake, 5);
    this.burst(px, fy - 30, "#AED581", 18);
    sound.explosion();
    p.hp = 0;
  }

  private explodeArea(x: number, y: number, rowSpan: number, colSpan: number, dmg: number, color: string): void {
    const c = this.colAt(x);
    const r = this.rowAt(y, x);
    for (const z of [...this.zombies]) {
      if (this.isZombieAlive(z) && !z.hypno && Math.abs(z.r - r) <= rowSpan && Math.abs(this.colAt(z.x) - c) <= colSpan) {
        this.damageZombie(z, dmg, true, true, false, 0, true);
      }
    }
    this.screenShake = Math.max(this.screenShake, 9);
    this.burst(x, y, color, 34, 280);
    sound.explosion();
  }

  private updateZombies(dt: number): void {
    for (const z of [...this.zombies]) {
      z.flash = Math.max(0, z.flash - dt);

      if (z.state === "dying") {
        z.stateT -= dt;
        if (z.stateT > TIMINGS.zombie.dyingSec - TIMINGS.zombie.dyingStepSec) {
          z.x -= TIMINGS.zombie.dyingStepPxPerSec * dt;
        }
        if (z.stateT <= 0) {
          const idx = this.zombies.indexOf(z);
          if (idx >= 0) this.zombies.splice(idx, 1);
        }
        continue;
      }
      if (z.state === "mowed") {
        z.stateT -= dt;
        z.x += (z.mowedVx ?? 320) * dt;
        z.mowedVy = (z.mowedVy ?? -260) + 920 * dt;
        z.mowedOffsetY = (z.mowedOffsetY ?? 0) + z.mowedVy * dt;
        z.mowedRot = (z.mowedRot ?? 0) + 9.5 * dt;
        if (z.stateT <= 0) {
          const idx = this.zombies.indexOf(z);
          if (idx >= 0) this.zombies.splice(idx, 1);
        }
        continue;
      }

      if (z.butter > 0) {
        z.butter -= dt;
        continue;
      }
      if (z.freeze > 0) {
        z.freeze -= dt;
        continue;
      }
      // Таймер замедления тикает только после разморозки (ТЗ §14.1: 4 с freeze + 10 с slow).
      if (z.slow > 0) z.slow -= dt;
      if (z.state === "tangled") {
        z.stateT -= dt;
        if (z.stateT <= 0) z.state = "walk";
        continue;
      }
      if (z.hypno) {
        z.x += 34 * dt;
        for (const other of [...this.zombies]) {
          if (this.isZombieAlive(other) && other !== z && !other.hypno && other.r === z.r && Math.abs(other.x - z.x) < 56) {
            this.damageZombie(other, 120 * dt, true, true);
          }
        }
        if (z.x > CANVAS_W + 100) this.killZombie(z);
        continue;
      }

      const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
      const inWaterNow =
        this.loc === "pool" && [2, 3].includes(z.r) && z.x <= this.geom.gridX + this.geom.gridW + 18 && z.x >= this.geom.gridX - 18;
      if (inWaterNow && !z.inWater) {
        z.inWater = true;
        this.burst(z.x, fy - 14, "#B3E5FC", 12, 130);
        sound.plantWater();
      } else if (!inWaterNow) {
        z.inWater = false;
      }

      if (z.def.id === "boss_cola" && !z.colaDone) {
        z.colaT -= dt;
        if (z.colaT <= 0) {
          z.colaDone = true;
          z.state = "dash";
          z.stateT = TIMINGS.cola.dashSec;
          sound.cola();
          this.float(z.x, fy - 110, "ПШШШ!", "#FF5252");
        }
      }
      if (z.state === "dash") {
        z.stateT -= dt;
        z.x -= 360 * dt;
        if (Math.random() < 0.45) {
          this.burst(z.x + 28, fy - 58, "#FFFFFF", 2, 70);
        }
        if (z.stateT <= 0) z.state = "walk";
        continue;
      }
      if (z.def.id === "boss_juice") {
        z.healT -= dt;
        if (z.state === "heal") {
          z.stateT -= dt;
          if (z.stateT <= 0) {
            z.state = "walk";
            z.hp = Math.min(z.maxHp, z.hp + z.maxHp * TIMINGS.juice.healRatio);
            this.float(z.x, fy - 100, "Хлюп! +HP", "#81C784");
          }
          continue;
        }
        if (z.healT <= 0 && z.hp < z.maxHp) {
          z.state = "heal";
          z.stateT = TIMINGS.juice.healSec;
          z.healT = TIMINGS.juice.cycleSec;
          sound.juice();
          continue;
        }
      }
      if (z.def.id === "boss_headshake") {
        z.shakeT -= dt;
        if (z.state === "shake") {
          z.stateT -= dt;
          if (Math.random() < 0.4) {
            this.burst(z.x, fy - 98, "#FFE082", 2, 95);
          }
          if (z.stateT <= 0) z.state = "walk";
        } else if (z.shakeT <= 0) {
          z.state = "shake";
          z.stateT = TIMINGS.headshake.shakeSec;
          z.shakeT = TIMINGS.headshake.cycleSec;
          z.slow = 0;
          sound.headshake();
          for (const p of this.plants) {
            if (p.r === z.r && Math.abs(cellCenterX(this.geom, p.c) - z.x) < this.geom.cellW * 1.6) {
              p.stun = TIMINGS.headshake.stunSec;
            }
          }
        }
      }
      if (z.def.id === "boss_super_snowmobile") {
        z.healT -= dt;
        if (z.healT <= 0 && z.x < CANVAS_W - 20) {
          z.healT = TIMINGS.snowmobile.boulderSec;
          this.projs.push({
            x: z.x - 40,
            y: fy - 62,
            sx: 0,
            sy: 0,
            tx: 0,
            ty: 0,
            vx: -260,
            vy: 0,
            dmg: 900,
            r: z.r,
            kind: "snowball",
            t: 0,
            dur: 99,
            pierce: false,
            aoe: false,
          });
          sound.snow();
        }
      }

      const ZT = TIMINGS.zombie;
      const slowFactor = z.slow > 0 ? ZT.slowFactor : 1;
      const lurchAvg = ZT.lurchMin + ZT.lurchAmp * (2 / Math.PI);
      const spd = zombieSpeedPxPerSec(z.def.speed, this.geom.cellW, z.secPerCell) * slowFactor;
      const col = this.colAt(z.x);
      const cell = col >= 0 && col < GRID_COLS && z.r >= 0 && z.r < this.geom.rows ? this.grid[z.r][col] : null;

      if (z.state === "eat" && cell) {
        if (!this.cellHasFood(cell)) {
          z.state = "walk";
          z.eatC = -1;
          continue;
        }
        const eatMul = slowFactor;
        z.eatSoundT = (z.eatSoundT ?? 0.08) - dt;
        if (z.eatSoundT <= 0) {
          z.eatSoundT = ZT.eatCycleSec;
          z.eatAlt = !z.eatAlt;
          sound.chomp(z.eatAlt);
          if (cell.plant) cell.plant.recoil = ZT.biteRecoil;
          this.burst(cellCenterX(this.geom, col) + 8, fy - 42, cell.armor > 0 ? "#FF9800" : "#81C784", 3, 75);
        }
        if (cell.plant && cell.plant.def.kind === "garlic" && cell.armor <= 0) {
          z.stateT += dt;
          cell.plant.hp -= 40 * eatMul * dt;
          if (z.stateT > 1.4) {
            z.stateT = 0;
            z.state = "walk";
            const dir = Math.random() < 0.5 ? 1 : -1;
            let nr = z.r + dir;
            if (
              nr < 0 ||
              nr >= this.geom.rows ||
              !this.enabledRows.includes(nr) ||
              (this.loc === "pool" && [2, 3].includes(nr) && !z.def.water)
            ) {
              nr = z.r - dir;
            }
            if (nr >= 0 && nr < this.geom.rows && this.enabledRows.includes(nr)) {
              z.r = nr;
              this.float(z.x, rowFootY(this.geom, z.r) - 80, "Фи, чеснок!", "#AED581");
            }
            cell.plant.hp -= 25;
          }
          continue;
        }
        if (cell.armor > 0) {
          cell.armor -= z.def.eatDps * eatMul * dt;
          if (cell.armor <= 0) {
            cell.armor = 0;
            this.burst(z.x, fy - 36, "#FF8C42", 10);
          }
        } else if (cell.plant) {
          cell.plant.hp -= z.def.eatDps * eatMul * dt;
          if (cell.plant.hp <= 0) {
            if (cell.plant.id === "hypno_shroom") {
              z.hypno = true;
              z.state = "walk";
              z.eatC = -1;
              this.float(z.x, fy - 90, "Гипноз!", "#E040FB");
              this.burst(z.x, fy - 42, "#E040FB", 14);
            }
            cell.plant = null;
            cell.plantId = null;
          }
        } else if (cell.lily && (cell.lilyHp ?? 0) > 0) {
          cell.lilyHp = (cell.lilyHp ?? 0) - z.def.eatDps * eatMul * dt;
          if (cell.lilyHp <= 0) {
            cell.lily = false;
            cell.lilyHp = 0;
            this.burst(cellCenterX(this.geom, col), fy - 8, "#B3E5FC", 8);
          }
        } else if (cell.pot && (cell.potHp ?? 0) > 0) {
          cell.potHp = (cell.potHp ?? 0) - z.def.eatDps * eatMul * dt;
          if (cell.potHp <= 0) {
            cell.pot = false;
            cell.potHp = 0;
            this.burst(cellCenterX(this.geom, col), fy - 8, "#FF8C42", 8);
          }
        }
        continue;
      }

      z.walkPhase =
        (z.walkPhase ?? z.phase) + dt * ((2 * Math.PI) / ZT.walkCycleSec) * (z.def.speed / ZT.refSpeedUnits) * slowFactor;
      const lurch = z.sled || z.def.id === "boss_super_snowmobile" ? 1 : ZT.lurchMin + ZT.lurchAmp * Math.abs(Math.sin(z.walkPhase));
      const lurchNorm = z.sled || z.def.id === "boss_super_snowmobile" ? 1 : lurchAvg;
      z.x -= (spd * lurch) / lurchNorm * dt;

      if (z.def.smash && cell && cell.plant) {
        this.burst(cellCenterX(this.geom, col), fy - 36, "#FF8A80", 16);
        cell.plant.hp = 0;
        cell.plant = null;
        cell.plantId = null;
        this.screenShake = Math.max(this.screenShake, 5);
        sound.explosion();
        continue;
      }
      if (cell && col >= 0 && col < GRID_COLS && this.cellHasFood(cell) && z.x <= cellCenterX(this.geom, col) + this.geom.cellW * 0.25) {
        z.state = "eat";
        z.eatR = z.r;
        z.eatC = col;
        z.stateT = 0;
        z.eatSoundT = 0.08;
        continue;
      }

      if (z.x < this.geom.gridX + 12) {
        if (this.mowers[z.r]) {
          this.mowers[z.r] = false;
          this.mowerActive[z.r] = true;
          sound.mower();
        } else if (!this.mowerActive[z.r] && !z.hypno) {
          this.state = "lost";
          this.stateT = 0;
          sound.lose();
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (const pr of this.projs) {
      if (pr.dead) continue;
      if (pr.t < 0) {
        pr.t += dt;
        continue;
      }
      if (pr.kind === "lob") {
        pr.t += dt;
        const u = Math.min(1, pr.t / pr.dur);
        pr.x = pr.sx + (pr.tx - pr.sx) * u;
        pr.y = pr.sy + (pr.ty - pr.sy) * u - 140 * Math.sin(u * Math.PI);
        if (u >= 1) {
          pr.dead = true;
          if (pr.target && this.zombies.includes(pr.target) && this.isZombieAlive(pr.target)) {
            const z = pr.target;
            this.damageZombie(z, pr.dmg, true, true, (pr.slow ?? 0) > 0, pr.freeze ?? 0, false, pr.slow || TIMINGS.zombie.slowSec);
            if (pr.butter) {
              z.butter = pr.butter;
              this.float(z.x, rowFootY(this.geom, z.r) - 96, "Масло!", "#FFE082");
              sound.butter();
            }
            this.burst(z.x, rowFootY(this.geom, z.r) - 42, pr.slow || pr.freeze ? "#B3E5FC" : "#AED581", 8);
          } else if (pr.aoe) {
            for (const z of [...this.zombies]) {
              if (this.isZombieAlive(z) && !z.hypno && Math.hypot(z.x - pr.tx, rowFootY(this.geom, z.r) - 42 - pr.ty) < this.geom.cellW * 1.45) {
                this.damageZombie(z, pr.dmg, true, true, (pr.slow ?? 0) > 0, pr.freeze ?? 0, false, pr.slow || TIMINGS.zombie.slowSec);
              }
            }
            this.burst(pr.tx, pr.ty, pr.slow || pr.freeze ? "#B3E5FC" : "#66BB6A", 18, 210);
          }
          if (pr.butter) sound.butter();
        }
        continue;
      }
      if (pr.kind === "homing") {
        let tgt = pr.target;
        if (!tgt || !this.zombies.includes(tgt) || !this.isZombieAlive(tgt)) {
          tgt = this.zombies.find((z) => this.isZombieAlive(z) && !z.hypno) ?? null;
          pr.target = tgt;
          if (!tgt) {
            pr.dead = true;
            continue;
          }
        }
        const tx = tgt.x;
        const ty = rowFootY(this.geom, tgt.r) - 52;
        const dx = tx - pr.x;
        const dy = ty - pr.y;
        const dist = Math.hypot(dx, dy) || 1;
        pr.x += (dx / dist) * 580 * dt;
        pr.y += (dy / dist) * 580 * dt;
        if (dist < 26) {
          this.damageZombie(tgt, pr.dmg, false, false);
          pr.dead = true;
          this.burst(tx, ty, "#B2EBF2", 6);
        }
        continue;
      }
      if (pr.kind === "star" && pr.vy !== 0) {
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.t += dt;
        for (const z of [...this.zombies]) {
          if (this.isZombieAlive(z) && !z.hypno && Math.abs(z.x - pr.x) < 34 && Math.abs(rowFootY(this.geom, z.r) - 50 - pr.y) < this.geom.cellH * 0.45) {
            this.damageZombie(z, pr.dmg, false, false);
            pr.dead = true;
            this.burst(pr.x, pr.y, "#FFD740", 5);
            break;
          }
        }
        if (pr.t > pr.dur) pr.dead = true;
        continue;
      }

      pr.x += pr.vx * dt;
      if (pr.kind === "snowball") {
        const col = this.colAt(pr.x);
        if (col >= 0 && col < GRID_COLS) {
          const shielded = this.plants.some((pl) => pl.id === "umbrella_leaf" && Math.abs(pl.r - pr.r) <= 1 && Math.abs(pl.c - col) <= 1);
          if (shielded) {
            pr.dead = true;
            this.burst(pr.x, pr.y, "#E1F5FE", 8);
            continue;
          }
          const cell = this.grid[pr.r][col];
          if (cell.plant) {
            cell.plant.hp -= pr.dmg;
            pr.dead = true;
          }
        }
        if (pr.x < this.geom.gridX) {
          if (this.mowers[pr.r]) {
            this.mowers[pr.r] = false;
            this.mowerActive[pr.r] = true;
            sound.mower();
          }
          pr.dead = true;
        }
        continue;
      }

      if (pr.x > CANVAS_W + 40 || pr.x < this.geom.gridX - 60) {
        pr.dead = true;
        continue;
      }

      // Roof slope collision for straight-fired peas from columns < 4 hitting the ridge at col 4.2
      if (this.loc === "roof" && (pr.kind === "pea" || pr.kind === "snow" || pr.kind === "fire") && pr.vx > 0) {
        const ridgeX = this.geom.gridX + 4.2 * this.geom.cellW;
        if (pr.sx < ridgeX && pr.x >= ridgeX) {
          pr.dead = true;
          this.burst(pr.x, pr.y, "#E1F5FE", 5, 70);
          continue;
        }
      }

      if (pr.kind === "pea" || pr.kind === "snow") {
        const col = this.colAt(pr.x);
        if (col >= 0 && col < GRID_COLS) {
          const pl = this.grid[pr.r][col].plant;
          if (pl && pl.id === "torchwood") {
            if (pr.kind === "snow") {
              pr.kind = "pea";
            } else {
              pr.kind = "fire";
              pr.dmg *= 2;
              pr.pierce = true;
            }
            this.burst(pr.x, pr.y, "#FFB74D", 5);
          }
        }
      }

      let hit: ZombieInstance | null = null;
      for (const z of this.zombies) {
        if (!this.isZombieAlive(z) || z.hypno || z.r !== pr.r) continue;
        if (Math.abs(z.x - pr.x) < 34 && Math.abs(rowFootY(this.geom, z.r) - 52 - pr.y) < this.geom.cellH * 0.55) {
          if (!hit || z.x < hit.x) hit = z;
        }
      }
      if (hit) {
        this.damageZombie(hit, pr.dmg, false, false, pr.kind === "snow");
        this.burst(pr.x, pr.y, pr.kind === "snow" ? "#B3E5FC" : pr.kind === "fire" ? "#FFB74D" : "#8BC34A", 6, 100);
        if (!pr.pierce) pr.dead = true;
      }
    }
    this.projs = this.projs.filter((p) => !p.dead);
  }

  private updateParticles(dt: number): void {
    for (const pt of this.parts) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 320 * dt;
      pt.life -= dt;
    }
    this.parts = this.parts.filter((pt) => pt.life > 0);
    for (const d of this.debris) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += TIMINGS.zombie.debrisGravity * dt;
      d.rot += d.vrot * dt;
      if (d.y >= d.groundY) {
        d.y = d.groundY;
        if (!d.bounced) {
          d.bounced = true;
          d.vy = -Math.abs(d.vy) * TIMINGS.zombie.debrisBounce;
          d.vx *= 0.45;
          d.vrot *= 0.35;
        } else {
          d.vy = 0;
          d.vx *= 0.85;
          d.vrot = 0;
        }
      }
      d.life -= dt;
    }
    this.debris = this.debris.filter((d) => d.life > 0);
    for (const t of this.texts) {
      t.y -= 30 * dt;
      t.life -= dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
  }

  private drawContactShadow(ctx: CanvasRenderingContext2D, x: number, footY: number, rx: number, ry: number): void {
    ctx.save();
    ctx.fillStyle = "rgba(8, 16, 28, 0.34)";
    ctx.beginPath();
    ctx.ellipse(x, footY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawWaterRipples(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, phase: number): void {
    const rShift = (Math.sin(this.time * 3 + phase) + 1) * 4;
    ctx.save();
    ctx.strokeStyle = "rgba(225, 248, 255, 0.65)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(x, y, w + rShift, 7 + rShift * 0.28, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(180, 236, 255, 0.38)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(x, y + 1, w * 1.28 - rShift * 0.5, 9.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawAmbientLighting(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    if (this.loc === "night") {
      // Soft moonlight vignette + twinkling New Year tree & house window glow
      const nightWash = ctx.createRadialGradient(CANVAS_W * 0.52, CANVAS_H * 0.45, 260, CANVAS_W * 0.52, CANVAS_H * 0.45, 920);
      nightWash.addColorStop(0, "rgba(18, 36, 86, 0.04)");
      nightWash.addColorStop(1, "rgba(6, 12, 34, 0.28)");
      ctx.fillStyle = nightWash;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.globalCompositeOperation = "lighter";
      // House window glow (left side)
      const pulse = 0.88 + 0.12 * Math.sin(this.time * 2.4);
      const drawGlow = (gx: number, gy: number, rad: number, color: string) => {
        const g = ctx.createRadialGradient(gx, gy, 4, gx, gy, rad);
        g.addColorStop(0, color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
      };
      drawGlow(180, 215, 160, `rgba(255, 196, 88, ${0.18 * pulse})`);
      drawGlow(148, 520, 130, `rgba(255, 184, 72, ${0.14 * pulse})`);
      // Christmas tree & holiday garland glows (right)
      drawGlow(1510, 680, 180, `rgba(255, 210, 110, ${0.16 * (0.85 + 0.15 * Math.sin(this.time * 3.5))})`);
      drawGlow(1525, 580, 110, `rgba(110, 230, 255, ${0.12 * (0.8 + 0.2 * Math.cos(this.time * 4.1))})`);
    } else if (this.loc === "pool") {
      // Shimmering sunlight water caustics in rows 2 & 3
      ctx.globalCompositeOperation = "lighter";
      const poolTop = this.geom.gridY + 2 * this.geom.cellH + 8;
      const poolBot = this.geom.gridY + 4 * this.geom.cellH - 8;
      for (let i = 0; i < 10; i++) {
        const cx = this.geom.gridX + ((i * 118 + this.time * 18) % (this.geom.gridW - 60)) + 30;
        const cy = poolTop + 18 + ((i * 53) % Math.max(20, poolBot - poolTop - 36));
        const a = 0.08 + 0.07 * Math.sin(this.time * 3 + i * 1.4);
        const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 56);
        cg.addColorStop(0, `rgba(210, 250, 255, ${a})`);
        cg.addColorStop(1, "rgba(210, 250, 255, 0)");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 54, 18, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Dynamic warm unit lighting: torchwood, fire peas, sunflowers, starfruits
    ctx.globalCompositeOperation = "lighter";
    for (const p of this.plants) {
      if (p.hp <= 0) continue;
      const px = cellCenterX(this.geom, p.c);
      const fy = rowFootY(this.geom, p.r) + roofSlopeOffsetY(this.loc, px, this.geom, p.r);
      if (p.id === "torchwood" || p.id === "jalapeno") {
        const rad = 115 + Math.sin(this.time * 9 + p.phase) * 10;
        const fg = ctx.createRadialGradient(px, fy - 48, 8, px, fy - 48, rad);
        fg.addColorStop(0, "rgba(255, 138, 36, 0.28)");
        fg.addColorStop(1, "rgba(255, 110, 20, 0)");
        ctx.fillStyle = fg;
        ctx.fillRect(px - rad, fy - 48 - rad, rad * 2, rad * 2);
      } else if (p.id === "sunflower" || p.id === "twin_sunflower" || p.id === "sun_shroom") {
        const rad = this.loc === "night" ? 95 : 58;
        const sg = ctx.createRadialGradient(px, fy - 44, 6, px, fy - 44, rad);
        sg.addColorStop(0, this.loc === "night" ? "rgba(255, 224, 102, 0.16)" : "rgba(255, 232, 130, 0.08)");
        sg.addColorStop(1, "rgba(255, 224, 102, 0)");
        ctx.fillStyle = sg;
        ctx.fillRect(px - rad, fy - 44 - rad, rad * 2, rad * 2);
      }
    }
    for (const pr of this.projs) {
      if (pr.kind === "fire") {
        const fg = ctx.createRadialGradient(pr.x, pr.y, 4, pr.x, pr.y, 44);
        fg.addColorStop(0, "rgba(255, 145, 42, 0.34)");
        fg.addColorStop(1, "rgba(255, 110, 20, 0)");
        ctx.fillStyle = fg;
        ctx.fillRect(pr.x - 44, pr.y - 44, 88, 88);
      }
    }
    ctx.restore();
  }

  public render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    const cameraX = this.flow.cameraX;
    const zoom = this.flow.zoom;
    ctx.save();
    if (this.screenShake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.screenShake, (Math.random() - 0.5) * this.screenShake);
    }
    if (zoom !== 1 || cameraX !== 0) {
      // Виртуальная камера (ТЗ §8.1): фон остаётся 1600×900, сдвиг до +240 px и зум 1.04x
      ctx.translate(CANVAS_W / 2, CANVAS_H / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-CANVAS_W / 2 - cameraX, -CANVAS_H / 2);
    }
    ctx.drawImage(this.bgCanvas, 0, 0);
    if (cameraX > 0.5) this.drawWaitingScene(ctx);
    this.drawClosedRows(ctx);

    // Subtle PvZ hover highlight + ghost preview (aligned with Roof slope!)
    if ((this.selected || this.shovelActive) && this.state === "play" && this.flow.phase === "play") {
      const r = this.rowAt(this.mouse.y, this.mouse.x);
      const c = this.colAt(this.mouse.x);
      if (r >= 0 && r < this.geom.rows && c >= 0 && c < GRID_COLS) {
        const cx = cellCenterX(this.geom, c);
        const slopeOff = roofSlopeOffsetY(this.loc, cx, this.geom, r);
        const rx = this.geom.gridX + c * this.geom.cellW;
        const fy = rowFootY(this.geom, r) + slopeOff;
        const ry = fy - this.geom.cellH * 0.88;
        // Подсветка только выбранной клетки (без линий сетки по полю)
        if (this.shovelActive) {
          ctx.fillStyle = "rgba(255, 193, 7, 0.32)";
          ctx.fillRect(rx, ry, this.geom.cellW, this.geom.cellH);
        } else if (this.selected) {
          const cell = this.grid[r][c];
          cell.plantId = cell.plant?.id ?? null;
          const ok = checkPlacement(this.selected, cell, this.loc, r, this.enabledRows) === "ok";
          ctx.fillStyle = ok ? "rgba(130, 255, 170, 0.28)" : "rgba(255, 82, 82, 0.28)";
          ctx.fillRect(rx, ry, this.geom.cellW, this.geom.cellH);
          ctx.strokeStyle = ok ? "#A5F3C4" : "#FF8A80";
          ctx.lineWidth = 3;
          ctx.strokeRect(rx + 2, ry + 2, this.geom.cellW - 4, this.geom.cellH - 4);
          if (ok) {
            ctx.save();
            ctx.globalAlpha = 0.52;
            this.assets.drawUnitAnchored(ctx, this.selected, cx, fy, 118, 118);
            ctx.restore();
          }
        }
      }
    }

    // Draw each row in strict top-to-bottom depth order (Painter's Algorithm)
    for (let r = 0; r < this.geom.rows; r++) {
      // Static ground items (lily pads, pots, graves)
      for (let c = 0; c < GRID_COLS; c++) {
        const cell = this.grid[r][c];
        const px = cellCenterX(this.geom, c);
        const fy = rowFootY(this.geom, r) + roofSlopeOffsetY(this.loc, px, this.geom, r);
        if (cell.pot) {
          this.drawContactShadow(ctx, px, fy + 2, 34, 11);
          this.assets.drawUnitAnchored(ctx, "pot_icon", px, fy + 6, 110, 106);
        }
        if (cell.lily) {
          this.drawWaterRipples(ctx, px, fy - 4, 42, c * 1.1 + r);
          this.assets.drawUnitAnchored(ctx, "lily_pad", px, fy + 10, 116, 116);
        }
        if (cell.grave) {
          this.drawContactShadow(ctx, px, fy, 38, 12);
          this.assets.drawUnitAnchored(ctx, "gravestone", px, fy, 108, 108);
        }
      }

      // Lawn Mower / Pool Cleaner strictly aligned to rowFootY(r) (disabled on Roof!)
      if (this.mowers[r] || this.mowerActive[r]) {
        const mx = this.mowerX[r];
        const mFy = rowFootY(this.geom, r) + roofSlopeOffsetY(this.loc, mx, this.geom, r);
        const mId =
          this.loc === "pool" && [2, 3].includes(r) ? "mower_pool" : this.loc === "roof" ? "mower_roof" : "mower_lawn";
        this.drawContactShadow(ctx, mx, mFy, 38, 12);
        ctx.save();
        ctx.translate(mx, mFy + 2);
        if (this.mowerActive[r]) {
          ctx.rotate(-0.07 + Math.sin(this.time * 42) * 0.035);
        }
        this.assets.drawUnitAnchored(ctx, mId, 0, 0, 104, 104);
        ctx.restore();
      }

      // Задняя стенка Тыквы — за растением (двухслойная броня, ТЗ §16.2)
      const pumpkinSize = Math.min(this.geom.cellW, this.geom.cellH) + 18;
      for (let c = 0; c < GRID_COLS; c++) {
        const cell = this.grid[r][c];
        if (cell.armor > 0) {
          const px = cellCenterX(this.geom, c);
          const lift = (cell.lily ? -12 : 0) + (cell.pot ? -16 : 0);
          const fy = rowFootY(this.geom, r) + roofSlopeOffsetY(this.loc, px, this.geom, r) + lift;
          this.rig.drawPumpkinLayer(ctx, "back", cell.armor, cell.armorMax, px, fy, pumpkinSize);
        }
      }

      // Plants on this row
      for (const p of this.plants) {
        if (p.r !== r || p.hp <= 0) continue;
        this.drawAnimatedPlant(ctx, p);
      }

      // Передняя стенка Тыквы — поверх растения, стадии _d1/_d2 по остатку брони
      for (let c = 0; c < GRID_COLS; c++) {
        const cell = this.grid[r][c];
        if (cell.armor > 0) {
          const px = cellCenterX(this.geom, c);
          const lift = (cell.lily ? -12 : 0) + (cell.pot ? -16 : 0);
          const fy = rowFootY(this.geom, r) + roofSlopeOffsetY(this.loc, px, this.geom, r) + lift;
          this.rig.drawPumpkinLayer(ctx, "front", cell.armor, cell.armorMax, px, fy, pumpkinSize);
        }
      }

      // Zombies on this row sorted by x
      const rowZ = this.zombies.filter((z) => z.r === r).sort((a, b) => a.x - b.x);
      for (const z of rowZ) {
        this.drawZombie(ctx, z);
      }
    }

    for (const pr of this.projs) this.drawProjectile(ctx, pr);
    for (const s of this.suns) {
      this.drawContactShadow(ctx, s.x, s.ty + 22, 24, 8);
      this.assets.drawCentered(ctx, "sun", s.x, s.y, 76, 76);
    }

    // Falling zombie limbs, heads, and armor debris
    for (const d of this.debris) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, d.life / 0.35);
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      this.assets.drawCentered(ctx, d.sprite, 0, 0, d.size, d.size);
      ctx.restore();
    }

    for (const pt of this.parts) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.max);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    this.drawAmbientLighting(ctx);

    if (this.level.fog && this.fogClearT <= 0) this.drawFog(ctx);
    this.drawSnow(ctx);
    if (this.level.fog) {
      for (const p of this.plants) {
        if (p.id === "plantern") {
          const px = cellCenterX(this.geom, p.c);
          const py = rowFootY(this.geom, p.r) + roofSlopeOffsetY(this.loc, px, this.geom, p.r) - 40;
          const grad = ctx.createRadialGradient(px, py, 20, px, py, this.geom.cellW * 2.5);
          grad.addColorStop(0, "rgba(255, 240, 180, 0.52)");
          grad.addColorStop(1, "rgba(255, 240, 180, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(this.geom.gridX, this.geom.gridY, this.geom.gridW, this.geom.gridH);
        }
      }
    }
    ctx.restore();

    if (this.flow.phase === "play") {
      this.drawUi(ctx);

      for (const ft of this.texts) {
        ctx.globalAlpha = Math.min(1, ft.life);
        ctx.font = this.hudFont(24);
        ctx.textAlign = "center";
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#1B1726";
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;

      if (this.messageT > 0 && this.state === "play") {
        ctx.globalAlpha = Math.min(1, this.messageT);
        ctx.font = '900 46px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.lineJoin = "round";
        ctx.lineWidth = 9;
        ctx.strokeStyle = "#1B1726";
        ctx.strokeText(this.message, CANVAS_W / 2, 235);
        ctx.fillStyle = "#FFE082";
        ctx.fillText(this.message, CANVAS_W / 2, 235);
        ctx.globalAlpha = 1;
      }
    } else if (this.flow.phase === "ready_set_plant") {
      this.drawReadyBanners(ctx);
    }

    if (this.state !== "play") this.drawEnd(ctx);
  }

  /** Сцена за правым краем фона: снежная поляна и толпа ожидания из врагов уровня (ТЗ §8.1). */
  private drawWaitingScene(ctx: CanvasRenderingContext2D): void {
    const bx = CANVAS_W;
    const bg = ctx.createLinearGradient(bx, 0, bx + 320, 0);
    bg.addColorStop(0, "#1b3050");
    bg.addColorStop(1, "#0b1524");
    ctx.fillStyle = bg;
    ctx.fillRect(bx - 2, 0, 342, CANVAS_H);
    // Мягкое облако-переход на стыке фона (1600) и продолжения сцены — без резкого шва
    const seam = ctx.createLinearGradient(bx - 70, 0, bx + 130, 0);
    seam.addColorStop(0, "rgba(214, 232, 252, 0)");
    seam.addColorStop(0.35, "rgba(208, 228, 250, 0.55)");
    seam.addColorStop(1, "rgba(27, 48, 80, 0)");
    ctx.fillStyle = seam;
    ctx.fillRect(bx - 70, 0, 200, CANVAS_H);

    const snow = ctx.createLinearGradient(0, 560, 0, CANVAS_H);
    snow.addColorStop(0, "rgba(226, 242, 255, 0)");
    snow.addColorStop(0.35, "rgba(226, 242, 255, 0.9)");
    snow.addColorStop(1, "rgba(176, 206, 238, 0.97)");
    ctx.fillStyle = snow;
    ctx.beginPath();
    ctx.ellipse(bx + 130, CANVAS_H * 0.7, 260, 320, 0, 0, Math.PI * 2);
    ctx.fill();

    const ids = uniqueZombiesFromLevel(this.level.waves).filter((id) => id !== "boss_mini_imp");
    const picks = ids.slice(0, 9);
    picks.forEach((id, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = bx + 54 + col * 82 + ((i * 37) % 21);
      const s = i % 4 === 0 ? 1.1 : 0.9 + ((i * 13) % 5) * 0.04;
      const feetY = 380 + row * 112 + ((i * 53) % 27);
      const bob = Math.sin(this.uiTime * 2.1 + i * 1.7) * 4;
      const tilt = Math.sin(this.uiTime * 1.3 + i * 1.1) * 0.04;
      ctx.save();
      ctx.translate(x, feetY + bob);
      ctx.rotate(tilt);
      ctx.fillStyle = "rgba(10, 20, 36, 0.25)";
      ctx.beginPath();
      ctx.ellipse(0, 4, 34 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      this.assets.drawUnitAnchored(ctx, id, 0, 0, 140 * s, 140 * s);
      ctx.restore();
    });
  }

  /** «НА СТАРТ! → ВНИМАНИЕ! → САЖАЙ!» (ТЗ §8.1): крупные баннеры с масштабной анимацией. */
  private drawReadyBanners(ctx: CanvasRenderingContext2D): void {
    const banner = this.flow.banner;
    if (banner === "none") return;
    const label = this.flow.bannerLabel;
    const p = this.flow.bannerProgress;
    const pop = 1 + 0.38 * Math.pow(1 - Math.min(1, p / 0.45), 2);
    const alpha = Math.min(1, p * 7) * Math.min(1, Math.max(0, (1 - p) * 7 + 0.35));
    const colors: Record<string, [string, string]> = {
      ready: ["#FFF0BF", "#6B3410"],
      set: ["#FFD24A", "#6B3410"],
      plant: ["#FF8A1F", "#7A1408"],
    };
    const [fill, stroke] = colors[banner] ?? colors.ready;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(CANVAS_W / 2, CANVAS_H * 0.46);
    ctx.scale(pop, pop);
    ctx.rotate(-0.025);
    ctx.font = '900 118px Georgia, "Times New Roman", serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 24;
    ctx.strokeStyle = stroke;
    ctx.strokeText(label, 0, 0);
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#1b1220";
    ctx.strokeText(label, 0, 0);
    const grad = ctx.createLinearGradient(0, -64, 0, 64);
    grad.addColorStop(0, "#FFFFFF");
    grad.addColorStop(0.45, fill);
    grad.addColorStop(1, fill);
    ctx.fillStyle = grad;
    ctx.fillText(label, 0, 0);
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }

  private drawAnimatedPlant(ctx: CanvasRenderingContext2D, p: PlantInstance): void {
    const px = cellCenterX(this.geom, p.c);
    const cell = this.grid[p.r][p.c];
    const lift = (cell.lily ? -12 : 0) + (cell.pot ? -16 : 0) + roofSlopeOffsetY(this.loc, px, this.geom, p.r);
    const fy = rowFootY(this.geom, p.r) + lift;
    const sleeping = isSleeping(p.def, this.loc) && p.state !== "awake";
    const chewing = p.def.kind === "chomper" && p.chew > 0;
    const size = Math.min(this.geom.cellW, this.geom.cellH) + 18;

    this.drawContactShadow(ctx, px, fy, 36, 12);

    if (p.hidden) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      this.assets.drawUnitAnchored(ctx, p.id, px, fy + 10, size * 0.72, size * 0.56);
      ctx.restore();
      return;
    }

    const squash = Math.sin(this.time * 2.5 + p.phase) * 0.025 + (chewing ? Math.sin(this.time * 7) * 0.045 : 0);
    const recoil = -p.recoil * 0.09;
    const sy = 1 + squash + recoil;
    const sx = 1 - squash * 0.65 - recoil * 0.5;
    let jumpY = 0;
    if (p.def.kind === "squash" && p.state === "jump") {
      jumpY = -Math.sin((1 - p.stateT / TIMINGS.zombie.squashJumpSec) * Math.PI) * 115;
    }

    ctx.save();
    ctx.translate(px, fy + jumpY);
    ctx.rotate(Math.sin(this.time * 1.4 + p.phase) * 0.03 + recoil * 0.25);
    ctx.scale(sx, sy);
    if (sleeping) ctx.globalAlpha = 0.58;
    let spriteId = p.id;
    if (p.id === "wall_nut" || p.id === "tall_nut") {
      const stage = armorStage(p.hp, p.maxHp);
      if (stage && this.assets.get(`${p.id}${stage}`)) spriteId = `${p.id}${stage}`;
    } else if (p.id === "meme_dog") {
      if (chewing) spriteId = "meme_dog_chew";
      else if ((p.biteT ?? 0) > 0 && this.assets.get("meme_dog_bite")) spriteId = "meme_dog_bite";
    }
    this.assets.drawUnitAnchored(ctx, spriteId, 0, 0, size, size);
    const armId = PULT_ARM[p.id];
    if (armId && this.assets.get(armId)) {
      // Рычаг катапульты — отдельный слой из того же спрайта (анимация вращения — этап 4)
      this.assets.drawUnitAnchored(ctx, armId, 0, 0, size, size);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (sleeping) {
      ctx.font = 'bold 18px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillStyle = "#E1F5FE";
      ctx.textAlign = "center";
      ctx.fillText("Zzz…", px + 34, fy - size + 24 + Math.sin(this.time * 3) * 4);
    }
    if (chewing) {
      const chewMax = p.def.chewSec ?? TIMINGS.plants.chomperChewSec;
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(px - 32, fy - size + 6, 64, 7);
      ctx.fillStyle = "#FFD54F";
      ctx.fillRect(px - 31, fy - size + 7, 62 * Math.max(0, 1 - p.chew / chewMax), 5);
    }
  }

  private drawZombie(ctx: CanvasRenderingContext2D, z: ZombieInstance): void {
    const scale = z.def.scale ?? 1;
    const size = 150 * scale;
    const swim = !!z.inWater;
    const swimBob = swim ? Math.sin(this.time * 4.2 + z.phase) * 4.5 : 0;
    const wp = z.walkPhase ?? z.phase;
    const stepLift = z.state === "walk" && !swim && !z.sled ? -Math.abs(Math.sin(wp)) * 5 : 0;
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r) + swimBob + stepLift;

    if (!swim && z.state !== "mowed") {
      this.drawContactShadow(ctx, z.x, fy - swimBob - stepLift, 38 * scale, 12 * scale);
    }

    // Back water ripple rings when swimming in the Pool
    if (swim && z.state !== "mowed") {
      this.drawWaterRipples(ctx, z.x, rowFootY(this.geom, z.r) - 10, 42 * scale, z.phase);
    }

    const walkSquash = z.state === "walk" && !swim ? Math.sin(wp) * 0.045 : 0;
    const eatLunge = z.state === "eat" ? -Math.max(0, Math.sin(this.time * 14 + z.phase)) * 0.14 : 0;
    const shakeRot = z.state === "shake" ? Math.sin(this.time * 68) * 0.16 : 0;
    const shakeX = z.state === "shake" ? Math.sin(this.time * 78) * 6 : 0;
    let rot = (swim ? Math.sin(this.time * 4 + z.phase) * 0.08 - 0.08 : Math.sin(wp) * 0.065) + shakeRot + eatLunge;

    let dyingAlpha = 1;
    if (z.state === "dying") {
      const fall = Math.max(0, (0.54 - z.stateT) / 0.54);
      rot = fall * fall * 1.38;
      dyingAlpha = Math.min(1, z.stateT / 0.24);
    } else if (z.state === "mowed") {
      rot = z.mowedRot ?? 0;
      dyingAlpha = Math.min(1, z.stateT / 0.2);
    }

    // Determine clean PvZ visual damage sprite (pot/tray/sushki stages, armless, headless)
    const armorGone =
      (z.def.id === "boss_bucket_pot" || z.def.id === "boss_tray_shield" || z.def.id === "boss_sushki") && z.armor <= 0;
    const sledGone = z.def.id === "boss_snow_sled" && !z.sled;
    const baseId = armorGone || sledGone ? "boss_basic" : z.def.id;
    const headId = `${baseId}_headless`;
    const armId = `${baseId}_armless`;
    let spriteId = baseId;
    if (z.headLost && this.assets.get(headId)) {
      spriteId = headId;
    } else if (z.armLost && !z.def.smash && this.assets.get(armId)) {
      spriteId = armId;
    } else if (baseId === "boss_sushki" || baseId === "boss_bucket_pot" || baseId === "boss_tray_shield") {
      const stage = armorStage(z.armor, z.maxArmor);
      if (stage && this.assets.get(`${baseId}${stage}`)) spriteId = `${baseId}${stage}`;
    }

    const offsetY = z.state === "mowed" ? z.mowedOffsetY ?? 0 : swim ? 24 * scale : 0;

    ctx.save();
    ctx.globalAlpha = dyingAlpha;
    if (swim && z.state !== "mowed") {
      // Clip legs and lower waist strictly below the pool water surface!
      const waterCutY = rowFootY(this.geom, z.r) - 10;
      ctx.beginPath();
      ctx.rect(z.x - size * 1.2, waterCutY - size * 1.4, size * 2.4, size * 1.4);
      ctx.clip();
    }

    ctx.translate(z.x + shakeX, fy + offsetY);
    ctx.rotate(rot);
    ctx.scale(1 + walkSquash * 0.5, 1 - walkSquash);
    if (z.hypno) ctx.filter = "hue-rotate(265deg) saturate(1.8)";

    // For non-basic variants losing head mid-collapse, cleanly clip top head above hoodie collar
    if (z.headLost && !spriteId.endsWith("_headless")) {
      ctx.beginPath();
      ctx.rect(-size * 0.7, -size * 0.6, size * 1.4, size * 0.8);
      ctx.clip();
    }
    // Draw facing LEFT naturally (NO scale(-1, 1)!) so "BOSS" text on hoodie reads left-to-right!
    this.assets.drawUnitAnchored(ctx, spriteId, 0, 0, size, size);
    ctx.restore();

    // Front glistening pool wave crescent right across the submerged zombie's torso
    if (swim && z.state !== "mowed") {
      const waterY = rowFootY(this.geom, z.r) - 10;
      ctx.save();
      ctx.globalAlpha = dyingAlpha * 0.82;
      ctx.strokeStyle = "#E1F5FE";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(z.x, waterY + 2, 34 * scale, 6, 0, 0.1, Math.PI - 0.1);
      ctx.stroke();
      ctx.restore();
    }

    const tint =
      z.flash > 0
        ? "rgba(255,255,255,0.34)"
        : z.freeze > 0
          ? "rgba(129,212,250,0.40)"
          : z.slow > 0
            ? "rgba(41,182,246,0.22)"
            : z.butter > 0
              ? "rgba(255,224,130,0.30)"
              : "";
    if (tint && dyingAlpha > 0.15) {
      ctx.save();
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.ellipse(z.x, fy + offsetY - size * 0.45, size * 0.28, size * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (z.hypno) {
      ctx.font = "bold 18px Segoe UI";
      ctx.fillStyle = "#E040FB";
      ctx.textAlign = "center";
      ctx.fillText("💖 СВОЙ!", z.x, fy - size - 6);
    } else if (z.state === "shake") {
      ctx.font = "bold 16px Segoe UI";
      ctx.fillStyle = "#FFD54F";
      ctx.textAlign = "center";
      ctx.fillText("бррр-бл-бл!", z.x, fy - size - 8);
    } else if (z.state === "heal") {
      ctx.font = "bold 15px Segoe UI";
      ctx.fillStyle = "#81C784";
      ctx.textAlign = "center";
      ctx.fillText("хлюп-сёрб!", z.x, fy - size - 8);
    } else if (z.butter > 0) {
      ctx.font = "bold 16px Segoe UI";
      ctx.fillStyle = "#FFE082";
      ctx.textAlign = "center";
      ctx.fillText("🧈 масло!", z.x, fy - size - 8);
    }
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, pr: Projectile): void {
    if (pr.t < 0) return;
    if (pr.kind === "lob") {
      const id = pr.freeze || pr.slow ? "winter_melon_proj" : pr.butter ? "butter" : pr.dmg >= 80 ? "melon" : "cabbage";
      const s = pr.butter ? 50 : 66;
      this.drawContactShadow(ctx, pr.x, pr.ty + 28, 18, 6);
      this.assets.drawCentered(ctx, id, pr.x, pr.y, s, s);
      return;
    }
    const map: Record<Projectile["kind"], [string, number]> = {
      homing: ["spike_proj", 32],
      snow: ["snow_pea_proj", 34],
      fire: ["pea", 38],
      snowball: ["snowball_boss", 48],
      star: ["star_proj", 36],
      pea: ["pea", 34],
      lob: ["cabbage", 48],
    };
    const [id, sz] = map[pr.kind];
    if (pr.kind === "fire") {
      ctx.save();
      ctx.shadowColor = "#FF6D00";
      ctx.shadowBlur = 16;
      this.assets.drawCentered(ctx, id, pr.x, pr.y, sz, sz);
      ctx.restore();
    } else {
      this.assets.drawCentered(ctx, id, pr.x, pr.y, sz, sz);
    }
  }

  /** Мягкий многослойный облачный туман: клубы по краю без резкой вертикали-прямоугольника (Этап 3). */
  private drawFog(ctx: CanvasRenderingContext2D): void {
    const g = this.geom;
    const t = this.time;
    const left = g.gridX + g.gridW * 0.36;

    ctx.save();
    // 1. Плавная дымка-основа на всю правую часть экрана и плавный уход в 0 за правым краем (без шва)
    const bgLeft = left - 170;
    const bgRight = CANVAS_W + 140;
    const baseGrad = ctx.createLinearGradient(bgLeft, 0, bgRight, 0);
    baseGrad.addColorStop(0, "rgba(222, 240, 255, 0)");
    baseGrad.addColorStop(0.2, "rgba(224, 242, 255, 0.26)");
    baseGrad.addColorStop(0.42, "rgba(228, 244, 255, 0.52)");
    baseGrad.addColorStop(0.64, "rgba(234, 247, 255, 0.7)");
    baseGrad.addColorStop(0.86, "rgba(238, 249, 255, 0.8)");
    baseGrad.addColorStop(1, "rgba(238, 249, 255, 0)");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(bgLeft, 0, bgRight - bgLeft, CANVAS_H);

    // 2. Рваный облачный край: 3 слоя клубов, дрейфующих со временем
    for (let layer = 0; layer < 3; layer++) {
      const count = 18;
      for (let i = 0; i < count; i++) {
        const seed = layer * 37.1 + i * 9.7;
        const wob = Math.sin(t * (0.22 + layer * 0.1) + seed) * 34;
        const cx = left - 50 + layer * 70 + ((i * 67) % 150) + wob;
        const cy = ((i * 113 + layer * 57) % 940) - 20;
        const rad = 130 + ((i * 41 + layer * 29) % 90);
        const alpha = 0.14 + layer * 0.07;
        const cg = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
        cg.addColorStop(0, `rgba(244, 251, 255, ${alpha})`);
        cg.addColorStop(0.55, `rgba(234, 247, 255, ${alpha * 0.6})`);
        cg.addColorStop(1, "rgba(234, 247, 255, 0)");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Плотная пелена справа: крупные клубы до правого края экрана (плавно тают к краю)
    for (let i = 0; i < 12; i++) {
      const cx = CANVAS_W - 110 - (i % 3) * 60 + Math.sin(t * 0.16 + i * 1.9) * 24;
      const cy = 20 + i * 80 + ((i * 37) % 30);
      const rad = 190 + (i % 3) * 24;
      const cg = ctx.createRadialGradient(cx, cy, rad * 0.25, cx, cy, rad);
      cg.addColorStop(0, "rgba(240, 250, 255, 0.5)");
      cg.addColorStop(0.55, "rgba(232, 246, 255, 0.34)");
      cg.addColorStop(1, "rgba(232, 246, 255, 0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Снежные сугробы на закрытых (неактивных) рядах: 1-1 ряд [2], 1-2/1-3 ряды [1,2,3] (Этап 3). */
  private drawClosedRows(ctx: CanvasRenderingContext2D): void {
    const g = this.geom;
    const closed: number[] = [];
    for (let r = 0; r < g.rows; r++) {
      if (!this.enabledRows.includes(r)) closed.push(r);
    }
    if (closed.length === 0) return;
    const rnd = (i: number, r: number): number => {
      const x = Math.sin(i * 127.1 + r * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    const x0 = g.gridX - 4;
    const w = g.gridW + 8;
    for (const r of closed) {
      const y0 = g.gridY + r * g.cellH;
      const h = g.cellH;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, w, h);
      ctx.clip();
      // Основа сугроба: холодный снежный градиент вместо зелёной травы
      const grad = ctx.createLinearGradient(0, y0, 0, y0 + h);
      grad.addColorStop(0, "rgba(214, 234, 252, 0.93)");
      grad.addColorStop(0.45, "rgba(243, 250, 255, 0.95)");
      grad.addColorStop(1, "rgba(200, 224, 248, 0.93)");
      ctx.fillStyle = grad;
      ctx.fillRect(x0, y0, w, h);

      // Мягкие тени по верхней и нижней кромке ряда
      const topShade = ctx.createLinearGradient(0, y0, 0, y0 + 24);
      topShade.addColorStop(0, "rgba(112, 152, 204, 0.38)");
      topShade.addColorStop(1, "rgba(112, 152, 204, 0)");
      ctx.fillStyle = topShade;
      ctx.fillRect(x0, y0, w, 24);
      const botShade = ctx.createLinearGradient(0, y0 + h - 26, 0, y0 + h);
      botShade.addColorStop(0, "rgba(100, 140, 194, 0)");
      botShade.addColorStop(1, "rgba(92, 130, 186, 0.42)");
      ctx.fillStyle = botShade;
      ctx.fillRect(x0, y0 + h - 26, w, 26);

      // Волнообразные «надувы» вдоль верхнего и нижнего краёв (внутри ряда)
      const bumps = 22;
      for (let i = 0; i < bumps; i++) {
        const rx = 22 + rnd(i + 17, r) * 26;
        const ry = 9 + rnd(i + 31, r) * 8;
        const cx = Math.min(x0 + w - rx, Math.max(x0 + rx, x0 + ((i + 0.5) / bumps) * w + (rnd(i, r) - 0.5) * 26));
        const gTop = ctx.createRadialGradient(cx, y0 + ry * 0.5, 1, cx, y0 + ry * 0.5, rx);
        gTop.addColorStop(0, "rgba(252, 254, 255, 0.96)");
        gTop.addColorStop(0.7, "rgba(240, 249, 255, 0.85)");
        gTop.addColorStop(1, "rgba(240, 249, 255, 0)");
        ctx.fillStyle = gTop;
        ctx.beginPath();
        ctx.ellipse(cx, y0 + ry * 0.5, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        const bx = Math.min(x0 + w - rx, Math.max(x0 + rx, cx + 14));
        ctx.beginPath();
        ctx.ellipse(bx, y0 + h - ry * 0.55, rx * 0.9, ry * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Внутренние мягкие ложбины и блики
      for (let i = 0; i < 16; i++) {
        const cx = x0 + 30 + rnd(i * 3 + 5, r) * (w - 60);
        const cy = y0 + 18 + rnd(i * 5 + 11, r) * (h - 36);
        const rx = 26 + rnd(i + 23, r) * 34;
        const ry = 5 + rnd(i + 41, r) * 5;
        ctx.fillStyle = i % 3 === 0 ? "rgba(160, 192, 228, 0.22)" : "rgba(255, 255, 255, 0.42)";
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, (rnd(i + 53, r) - 0.5) * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      // Искристые снежинки
      for (let i = 0; i < 22; i++) {
        const sx = x0 + rnd(i * 7 + 13, r) * w;
        const sy = y0 + 8 + rnd(i * 11 + 19, r) * (h - 16);
        const tw = 0.5 + 0.5 * Math.sin(this.time * 2 + i + r);
        ctx.fillStyle = `rgba(255, 255, 255, ${0.5 + 0.45 * tw})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.1 + rnd(i + 61, r) * 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawSnow(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    for (let i = 0; i < 65; i++) {
      const spd = 45 + (i % 7) * 14;
      const sx = (i * 217 + this.time * spd * 0.35) % CANVAS_W;
      const sy = (i * 139 + this.time * spd) % CANVAS_H;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.5 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private hudFont(px: number, weight = "bold"): string {
    return `${weight} ${px}px "Trebuchet MS", Verdana, "Arial Black", sans-serif`;
  }

  private drawWoodPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, active = false): void {
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    if (active) {
      grad.addColorStop(0, "#8f6a2c");
      grad.addColorStop(1, "#5e3d16");
    } else {
      grad.addColorStop(0, "#7a4d26");
      grad.addColorStop(0.55, "#5e3a1a");
      grad.addColorStop(1, "#48280f");
    }
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 5, w, h, r);
    ctx.fill();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = active ? "#FFE082" : "#D7A86E";
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255, 236, 190, 0.35)";
    ctx.beginPath();
    ctx.roundRect(x + 4, y + 4, w - 8, h - 8, Math.max(2, r - 3));
    ctx.stroke();
  }

  private drawOutlinedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    fill: string,
    font: string,
    stroke = "#2b1a12",
    lineWidth = 5,
    align: CanvasTextAlign = "center"
  ): void {
    ctx.font = font;
    ctx.textAlign = align;
    ctx.lineJoin = "round";
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  private drawRedFlag(ctx: CanvasRenderingContext2D, x: number, baseY: number, h: number): void {
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = "#1b1220";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, baseY - h);
    ctx.stroke();
    ctx.strokeStyle = "#c9a15a";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, baseY - h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 2, baseY - h);
    ctx.lineTo(x + 24, baseY - h + 9);
    ctx.lineTo(x + 2, baseY - h + 18);
    ctx.closePath();
    ctx.fillStyle = "#E53935";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#5a1010";
    ctx.stroke();
    ctx.restore();
  }

  private drawUi(ctx: CanvasRenderingContext2D): void {
    const mg = this.level.minigame;
    const isBelt = this.level.conveyor || mg === "conveyor" || mg === "artillery";
    const trayW = 1006;

    // --- Верхний деревянный лоток семян ---
    this.drawWoodPanel(ctx, 14, 10, trayW, 114, 16);

    // --- Банк солнца (с подпрыгиванием и вспышкой при зачислении) ---
    const flash = Math.min(1, this.sunBankFlash / 0.25);
    const bankLift = -6 * flash;
    ctx.fillStyle = "rgba(30, 17, 8, 0.72)";
    ctx.beginPath();
    ctx.roundRect(24, 18 + bankLift, 112, 96, 12);
    ctx.fill();
    if (flash > 0) {
      ctx.fillStyle = `rgba(255, 236, 150, ${0.42 * flash})`;
      ctx.beginPath();
      ctx.roundRect(24, 18 + bankLift, 112, 96, 12);
      ctx.fill();
    }
    this.assets.drawCentered(ctx, "sun", 80, 54 + bankLift, 64 + 8 * flash, 64 + 8 * flash);
    this.drawOutlinedText(ctx, String(this.sun), 80, 108 + bankLift, "#FFE082", 'bold 26px Georgia, "Times New Roman", serif', "#2b1a12", 5);

    if (mg === "bowling" || mg === "whack") {
      this.drawOutlinedText(
        ctx,
        mg === "bowling" ? "Кликни по ряду — катится Орех-шар! (перезарядка 3 с)" : "Кликай по BOSS-зомби, чтобы дать им по шапке!",
        156,
        62,
        "#FFE082",
        this.hudFont(21),
        "#2b1a12",
        4,
        "left"
      );
      this.drawOutlinedText(ctx, "Газонокосилки защищают край двора.", 156, 94, "#E1F5FE", this.hudFont(16, "normal"), "#2b1a12", 3, "left");
    } else {
      const cw = this.cardWidth();
      const sx = this.cardStartX();
      for (let i = 0; i < this.seeds.length; i++) {
        const slot = this.seeds[i];
        const x = sx + i * cw;
        const y = 16;
        const w = cw - 6;
        const h = 102;
        const isSel = !!slot && this.selected === slot.id;

        // Карточка: светлая «бумага» в деревянной рамке
        const cg = ctx.createLinearGradient(0, y, 0, y + h);
        cg.addColorStop(0, "#F4E3BE");
        cg.addColorStop(1, "#D8BC86");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 9);
        ctx.fill();
        ctx.lineWidth = isSel ? 4 : 2.5;
        ctx.strokeStyle = isSel ? "#FFE082" : "#6b4423";
        ctx.stroke();

        if (!slot) continue;
        const def = PLANTS[slot.id];
        const onCd = slot.cd > 0;
        const canAfford = isBelt || this.sun >= def.cost;

        ctx.save();
        if (onCd || !canAfford) ctx.globalAlpha = 0.55;
        this.assets.drawCentered(ctx, slot.id, x + w / 2, y + 40, w - 10, 68);
        ctx.restore();

        if (onCd) {
          const frac = slot.cd / (slot.cdMax || 1);
          ctx.fillStyle = "rgba(20, 28, 44, 0.62)";
          ctx.fillRect(x + 2, y + 2 + (h - 4) * (1 - frac), w - 4, (h - 4) * frac);
          // Обратный отсчёт кулдауна
          this.drawOutlinedText(ctx, slot.cd >= 10 ? String(Math.ceil(slot.cd)) : slot.cd.toFixed(1), x + w / 2, y + 44, "#FFFFFF", this.hudFont(18), "#1b1220", 4);
        } else if (!isBelt) {
          this.drawOutlinedText(
            ctx,
            String(def.cost),
            x + w / 2,
            y + 95,
            canAfford ? "#FFE47A" : "#FF8A80",
            'bold 18px Georgia, "Times New Roman", serif',
            "#2b1a12",
            4
          );
        }
      }
    }

    // --- Кнопка лопаты ---
    this.drawWoodPanel(ctx, 1030, 16, 92, 98, 14, this.shovelActive);
    this.assets.drawCentered(ctx, "shovel", 1076, 56, 62, 62);
    this.drawOutlinedText(ctx, "Лопата", 1076, 102, "#FFE082", this.hudFont(14), "#2b1a12", 3);

    // --- Кнопки справа сверху (без эмодзи) ---
    const drawBtn = (x: number, w: number, text: string, active = false) => {
      this.drawWoodPanel(ctx, x, 16, w, 50, 12, active);
      this.drawOutlinedText(ctx, text, x + w / 2, 47, "#FFE082", this.hudFont(17), "#2b1a12", 4);
    };
    drawBtn(1152, 126, `Скорость ×${this.speedMul}`, this.speedMul > 1);
    drawBtn(1290, 126, sound.muted ? "Звук: выкл" : "Звук: вкл", false);
    drawBtn(1428, 150, "В меню", false);

    // --- Шкала прогресса справа налево с 1–3 красными флагами (PvZ) ---
    const waves = this.level.waves;
    const total = Math.max(1, waves.length);
    const barX = 1226;
    const barY = 850;
    const barW = 344;
    const barH = 16;
    this.drawWoodPanel(ctx, barX - 10, barY - 10, barW + 20, barH + 20, 12);

    // Лоток шкалы
    ctx.fillStyle = "#2f1d0e";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 6);
    ctx.fill();

    let progress: number;
    if (this.waveIdx >= total) {
      progress = 1;
    } else {
      const done = Math.max(0, this.waveIdx - 1);
      const partial = this.waveTracker ? Math.min(1, this.waveTracker.elapsed / TIMINGS.wave.maxWaitNormalSec) : 0;
      progress = Math.min(1, (done + partial) / total);
    }
    const fillW = Math.max(0, barW * progress);
    if (fillW > 0) {
      const fillGrad = ctx.createLinearGradient(0, barY, 0, barY + barH);
      fillGrad.addColorStop(0, "#9BE7FF");
      fillGrad.addColorStop(1, "#3FA9E0");
      ctx.fillStyle = fillGrad;
      ctx.beginPath();
      ctx.roundRect(barX + barW - fillW, barY, fillW, barH, 6);
      ctx.fill();
    }
    // Красные флаги на позициях флаговых волн
    const flagCount = waves.filter((w) => w.flag).length;
    const flagH = flagCount > 6 ? 22 : 30;
    waves.forEach((w, i) => {
      if (!w.flag) return;
      const frac = (i + 1) / total;
      const fx = barX + barW - barW * frac;
      this.drawRedFlag(ctx, fx, barY + barH + 2, flagH);
      ctx.fillStyle = "rgba(30, 17, 8, 0.85)";
      ctx.fillRect(fx - 1.5, barY, 3, barH);
    });
    // Маркер-голова зомби у правого края заполнения (прогресс идёт справа налево)
    const markerX = Math.max(barX + 6, Math.min(barX + barW - 6, barX + barW - fillW));
    if (this.assets.get("zombie_head")) {
      this.assets.drawCentered(ctx, "zombie_head", markerX, barY - 4, 34, 34);
    } else {
      ctx.fillStyle = "#8BC34A";
      ctx.beginPath();
      ctx.arc(markerX, barY - 4, 13, 0, Math.PI * 2);
      ctx.fill();
    }

    const locTitle =
      this.level.id === 41
        ? `Выживание (${LOCATIONS[this.loc].name}) · Пройдено флагов: ${this.flagsCompleted}`
        : `${LOCATIONS[this.loc].name} · Уровень ${this.level.id}: ${this.level.title}`;
    this.drawOutlinedText(ctx, locTitle, 1574, 830, "#FFE082", this.hudFont(16), "#1b1220", 4, "right");
  }

  private drawEnd(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "rgba(8, 12, 28, 0.75)";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.textAlign = "center";
    const won = this.state === "won";
    ctx.font = '900 72px Georgia, "Times New Roman", serif';
    ctx.lineWidth = 10;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1B1726";
    const title = won ? "ПОБЕДА!" : "ЗОМБИ ПРОРВАЛИСЬ…";
    ctx.strokeText(title, CANVAS_W / 2, 360);
    ctx.fillStyle = won ? "#FFD54F" : "#FF8A80";
    ctx.fillText(title, CANVAS_W / 2, 360);

    ctx.font = '24px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillStyle = "#E1F5FE";
    if (won) {
      const rew = this.level.reward.map((r) => PLANTS[r]?.name ?? r).join(", ");
      ctx.fillText(`Уровень ${this.level.id} пройден! Очки: ${this.score + Math.round(this.sun)}`, CANVAS_W / 2, 430);
      if (rew) ctx.fillText(`Открыто: ${rew}`, CANVAS_W / 2, 476);
    } else {
      ctx.fillText("Попробуй ещё раз — BOSS-зомби дошли до крыльца.", CANVAS_W / 2, 430);
    }

    const bw = 260;
    const bh = 64;
    const by = 540;
    const drawEndBtn = (bx: number, text: string) => {
      ctx.fillStyle = "rgba(74, 45, 24, 0.96)";
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 14);
      ctx.fill();
      ctx.strokeStyle = "#D7A86E";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.font = this.hudFont(24);
      ctx.fillStyle = "#FFE082";
      ctx.fillText(text, bx + bw / 2, by + 41);
    };
    drawEndBtn(CANVAS_W / 2 - bw - 24, "Играть снова");
    drawEndBtn(CANVAS_W / 2 + 24, won && this.level.id < 40 ? "Следующий уровень" : "В меню");

    if (this.stateT > 0.5) {
      this.endButtons = {
        again: [CANVAS_W / 2 - bw - 24, by, bw, bh],
        next: [CANVAS_W / 2 + 24, by, bw, bh],
      };
    }
  }

  public handleEndClick(x: number, y: number): boolean {
    if (this.state === "play") return false;
    if (this.stateT < 0.5 || !this.endButtons) return false;
    const hit = (b: [number, number, number, number]) => x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3];
    if (hit(this.endButtons.again)) {
      this.cb.onNext?.(this.level.id);
      return true;
    }
    if (hit(this.endButtons.next)) {
      if (this.state === "won" && this.level.id < 40 && this.cb.onNext) this.cb.onNext(this.level.id + 1);
      else this.cb.onExit();
      return true;
    }
    return false;
  }
}
