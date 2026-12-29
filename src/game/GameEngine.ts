import { PLANT_ALMANAC, PLANTS, type PlantDef } from "../config/plants";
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
import {
  ASH_TOTAL_SEC,
  ASH_CHARRED_SEC,
  ashPose,
  buildZombieRigLayers,
  clampImpTargetX,
  computeZombiePose,
  crossedEatContact,
  EAT_CYCLE_SEC,
  impLaunch,
  isDeadOrDying,
  resolveZombieRig,
  type ZombiePart,
} from "./zombieAnim";
import { ParticleSystem, type ParticlePreset } from "./ParticleSystem";
import {
  computePlantPose,
  isSunMaker,
  LILY_PLANT_LIFT_Y,
  PLANT_ANIM,
  plantFootOffsetPx,
  POT_PLANT_LIFT_Y,
  PULT_ARM_BY_ID,
  PULT_PAYLOAD_BY_ID,
  torchwoodConvert,
  type PlantPose,
} from "./plantAnim";
import { clamp01, easeInOutSine, easeOutQuad, lerp } from "./motion";
import {
  FIRE_SPLASH_RATIO,
  lobFlightTime,
  lobSample,
  MELON_SPLASH_RATIO,
  skySunInterval,
  solveLob,
  splashDamage,
  splashHits,
  sunCollectPos,
  sunflowerJump,
  sunLifeAlpha,
  velocityAngle,
} from "./ballistics";
import { loadProgress, saveProgress } from "../menu/MainMenu";
import { AssetLoader } from "../assets/AssetLoader";
import {
  SURVIVAL_STAGE_WAVES,
  loadSurvival,
  saveSurvival,
  type SurvivalCellSave,
} from "./SurvivalSave";
import { sound } from "../audio/SoundManager";
import { music } from "../audio/MusicPlayer";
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
  /** Секунд с момента посадки (для «плюха» приземления). */
  age: number;
  /** Остаток вспышки дула 0..1. */
  muzzle: number;
  /** Очередь микро-отдач (repeater/gatling/split_pea): задержки до следующего выстрела. */
  recoilQueue: number[];
  /** 0..1 плавный страх scaredy_shroom. */
  scare: number;
  /** Остаток фазы throw катапульты (бросок + пружина). */
  throwT: number;
  /** Следующий выстрел kernel_pult — маслом? */
  nextButter: boolean;
  /** Таймер пружинного выскакивания мины после взвода. */
  popT: number;
  /** Таймер сплющивания Кабачка после приземления. */
  landT: number;
  /** Таймер финального «глотка» Пса. */
  gulpT: number;
  wasChewing: boolean;
  chewCrumbT: number;
  zzzT: number;
  bounceT: number;
  lungeT: number;
  spinT: number;
  grimaceT: number;
  /** Таймер грызения Сугроба Могилоедом (3.5 с). */
  graveT: number;
  crumbT: number;
  /** Анимация «разгорающегося» солнца (0..1) для подсолнуха/солнцегриба. */
  glow: number;
  /** Отложенный выстрел катапульты (создаётся в фазе throw на 0.07 с). */
  pending?: { isButter: boolean; isMelon: boolean; released: boolean } | null;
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
  /** Утянут водорослью: по окончании таймера тонет. */
  tangledKelp?: boolean;
  /** Плавный переход на другой ряд (чеснок): откуда пришёл и остаток анимации. */
  rowFrom?: number;
  rowAnimT?: number;
  /** Этап 5: накопленное время анимации рига (замирает в масле/заморозке). */
  animT: number;
  /** Фаза цикла поедания 0..1 (укус на EAT_CONTACT_T). */
  eatPhase: number;
  /** Длительность текущего состояния (для нециклических треков). */
  stateDur: number;
  /** Пауза между ударами гиганта. */
  smashCd: number;
  /** Гигант уже бросил мини-импа (на 50 % HP). */
  impThrown: boolean;
  /** Таймер служебных частиц состояния (пар, капли, пепел). */
  fxT: number;
  prevWalkSin: number;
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
  kind: "pea" | "snow" | "fire" | "star" | "lob" | "homing" | "snowball" | "imp";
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
  /** Вращение спрайта в полёте (рад) и угловая скорость (рад/с). */
  rot?: number;
  vrot?: number;
  /** Баллистика навесных: гравитация и высота дуги; для остальных 0. */
  grav?: number;
  arcH?: number;
  /** Земля под снарядом (для мягкой тени по линии ряда). */
  groundY?: number;
  /** Явный спрайт снаряда (капуста/зерно/масло/арбуз/ледяной арбуз). */
  spriteId?: string;
  /** Доля сплэша при попадании (огненный горох 0.35); 0/undefined — без сплэша. */
  splash?: number;
  /** Горошина уже прошла через Факел (повторно не преобразуется). */
  torched?: boolean;
  /** Шар Ореха в боулинге: сколько рикошетов на ±1 ряд осталось. */
  bounces?: number;
  /** Орех-шар в боулинге (спрайт wall_nut, крупный, вращается). */
  bowl?: boolean;
  /** Отражён Зонтиком-тян (валун летит обратно; имп падает без спавна зомби). */
  reflected?: boolean;
}

interface SunOrb {
  x: number;
  y: number;
  ty: number;
  value: number;
  life: number;
  /** Дуга выпадения: старт и скорость. */
  sx?: number;
  sy?: number;
  vx?: number;
  vy?: number;
  g?: number;
  /** drop — прыжок/падение, idle — лежит, collect — летит в банк. */
  state?: "drop" | "idle" | "collect";
  collectT?: number;
  scale?: number;
  fromSky?: boolean;
  landed?: boolean;
  isCoin?: boolean;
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
  /** Продолжить Выживание с сохранённой расстановки после поражения. */
  onContinueSurvival?: () => void;
}

export interface GameEngineOptions {
  /** Пропустить предстартовый цикл (?skipIntro=1, e2e). */
  skipIntro?: boolean;
  /** Показать экран выбора колоды в фазе seed_choose. */
  seedChoice?: boolean;
  maxSlots?: number;
  unlocked?: string[];
  /** Выживание: восстановить поле из сейва этапа. */
  resumeSurvival?: boolean;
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
  /** Пул частиц ТЗ §13.3 (280 шт): брызги, листья, споры, искры, снежинки, Zzz. */
  private particles = new ParticleSystem();
  /** Глобальная вспышка заморозки Ледогриба (0.55 с). */
  private frostT = 0;
  /** Волна огня Перца вдоль ряда. */
  private fireWaves: { r: number; t: number; dur: number }[] = [];
  /** Украденный Магнитом металл, летящий к растению. */
  private magnetFlies: { x: number; y: number; sx: number; sy: number; tx: number; ty: number; t: number; dur: number; sprite: string; size: number }[] = [];
  /** Кофе-боб: мягкий спуск на спящий гриб (0.8 с). */
  private coffeeFx: { x: number; y: number; t: number; dur: number }[] = [];
  /** Ударные кольца взрывов/приземлений. */
  private shockwaves: { x: number; y: number; t: number; dur: number; r: number; color: string }[] = [];
  /** Ледяной след саней по ряду (ТЗ §14): L..R, прозрачность, флаг таяния от Перца. */
  private iceTrails: ({ L: number; R: number; alpha: number; melt: number } | null)[] = [];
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
  public touchMode =
    typeof window !== "undefined" &&
    (Boolean(window.matchMedia?.("(pointer: coarse)")?.matches) ||
      (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0));
  private dragPlantId: string | null = null;
  private dragWasSelected = false;
  private dragShovel = false;
  private dragWasShovel = false;
  private dragSwipeCollect = false;
  private dragMoved = false;
  private dragStart = { x: 0, y: 0 };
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
  private glowSprites: Map<string, HTMLCanvasElement> | null = null;
  /** Монеты игрока (копятся между уровнями в прогрессе). */
  private coins = 0;
  /** Выживание: сколько этапов (по 2 флага) пройдено. */
  private survivalStage = 0;
  /** Выживание: пауза между этапами (открыт выбор колоды). */
  private survivalPause = false;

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
    this.coins = loadProgress().coins ?? 0;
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
    if (this.level.id === 41 && opts.resumeSurvival) this.restoreSurvival();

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

  // --- Горячие клавиши (план 6.3): Space — пауза, 1–9 — карточка, S — лопата, Esc — снять выбор/продолжить ---
  public handleKey(key: string): boolean {
    const k = key.length === 1 ? key.toLowerCase() : key;
    if (k === " " || k === "spacebar") {
      this.togglePause();
      return true;
    }
    if (k === "Escape") {
      if (this.paused) {
        this.paused = false;
        return true;
      }
      if (this.selected || this.shovelActive) {
        this.selected = null;
        this.shovelActive = false;
        return true;
      }
      return false;
    }
    if (this.paused || this.survivalPause || this.state !== "play" || this.flow.phase !== "play") return false;
    if (k.length === 1 && k >= "1" && k <= "9") {
      this.selectSeedSlot(Number(k) - 1);
      return true;
    }
    if (k === "s" || k === "ы") {
      this.shovelActive = !this.shovelActive;
      this.selected = null;
      sound.plant();
      return true;
    }
    return false;
  }

  private togglePause(): void {
    if (this.state !== "play" || this.survivalPause) return;
    this.paused = !this.paused;
    if (this.paused) {
      this.selected = null;
      this.shovelActive = false;
    }
  }

  private selectSeedSlot(i: number): void {
    const slot = this.seeds[i];
    if (!slot || slot.cd > 0) return;
    this.shovelActive = false;
    this.selected = this.selected === slot.id ? null : slot.id;
    sound.plant();
  }

  // --- Выживание: этапы по 2 флага с сохранением расстановки (ТЗ §10.3) ---
  private checkSurvivalStage(): void {
    if (this.level.id !== 41 || this.survivalPause) return;
    const total = this.level.waves.length;
    const boundary = (this.survivalStage + 1) * SURVIVAL_STAGE_WAVES;
    if (boundary >= total || this.waveIdx < boundary) return;
    if (this.pendingFlagWave || this.zombies.some((z) => this.isZombieAlive(z) && !z.hypno)) return;
    this.enterSurvivalStage(boundary);
  }

  private enterSurvivalStage(nextWave: number): void {
    this.survivalStage++;
    this.survivalPause = true;
    this.selected = null;
    this.shovelActive = false;
    this.message = `Пройдено флагов: ${this.flagsCompleted}! Защита сохраняется, выбери новый набор карточек!`;
    this.messageT = 4.2;
    // Награда этапа: +150 солнца и восстановление потраченных косилок
    this.sun += 150;
    this.float(92, 96, "+150", "#FFD54F");
    this.restoreSurvivalMowers();
    this.saveSurvivalCheckpoint(nextWave);
    sound.sun();
    this.openStageChooser();
  }

  private restoreSurvivalMowers(): void {
    if (this.loc === "roof") return;
    for (let r = 0; r < this.geom.rows; r++) {
      if (!this.enabledRows.includes(r)) continue;
      if (!this.mowerActive[r]) {
        this.mowers[r] = true;
        this.mowerX[r] = this.geom.gridX - 54;
      }
    }
  }

  private openStageChooser(): void {
    if (this.chooser) return;
    this.chooser = new SeedChooserOverlay(
      this.unlocked,
      this.loc,
      `Выживание · этап ${this.survivalStage + 1}`,
      Math.max(1, this.seeds.length),
      (deck) => {
        this.applyChosenDeck(deck);
        this.closeStageChooser();
      },
      () => this.closeStageChooser(),
      this.level.waves.slice(this.waveIdx, this.waveIdx + SURVIVAL_STAGE_WAVES),
      false,
      "Оставить колоду"
    );
  }

  private closeStageChooser(): void {
    if (this.chooser) {
      this.chooser.destroy();
      this.chooser = null;
    }
    this.survivalPause = false;
    this.message = `Этап ${this.survivalStage + 1}: защита держится!`;
    this.messageT = 2.2;
  }

  private saveSurvivalCheckpoint(nextWave: number): void {
    const cells: SurvivalCellSave[] = [];
    for (let r = 0; r < this.geom.rows; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const cell = this.grid[r][c];
        const craterT = cell.craterT ?? 0;
        if (!cell.plant && !cell.pot && !cell.lily && !cell.grave && cell.armor <= 0 && craterT <= 0) continue;
        cells.push({
          r,
          c,
          plantId: cell.plant ? cell.plant.id : null,
          hp: cell.plant ? cell.plant.hp : 0,
          armor: cell.armor,
          armorMax: cell.armorMax,
          pot: cell.pot,
          potHp: cell.potHp ?? 0,
          lily: cell.lily,
          lilyHp: cell.lilyHp ?? 0,
          grave: cell.grave,


          craterT,
        });
      }
    }
    saveSurvival({
      v: 1,
      loc: this.loc,
      sun: this.sun,
      stage: this.survivalStage,
      flags: this.flagsCompleted,
      nextWave,
      time: this.time,
      deck: this.seeds.filter((s): s is NonNullable<typeof s> => !!s).map((s) => s.id),
      mowers: [...this.mowers],
      cells,
    });
  }

  private restoreSurvival(): void {
    const save = loadSurvival(this.loc);
    if (!save) return;
    this.sun = save.sun;
    this.survivalStage = save.stage;
    this.flagsCompleted = save.flags;
    this.time = save.time;
    this.waveIdx = Math.min(save.nextWave, this.level.waves.length);
    if (this.waveIdx > 0) {
      // Трекер последней волны: следующая придёт по обычному 60%-триггеру
      const tracker = createTracker(this.waveIdx - 1);
      tracker.elapsed = 0;
      this.waveTracker = tracker;
    }
    for (let r = 0; r < this.geom.rows; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const cell = this.grid[r][c];
        cell.plant = null;
        cell.plantId = null;
        cell.armor = 0;
        cell.armorMax = 0;
        cell.pot = false;
        cell.potHp = 0;
        cell.lily = false;
        cell.lilyHp = 0;
        cell.grave = false;
        cell.craterT = 0;
      }
    }
    this.plants = [];
    for (const cs of save.cells) {
      if (cs.r >= this.geom.rows || cs.c >= GRID_COLS) continue;
      const cell = this.grid[cs.r][cs.c];
      cell.armor = cs.armor;
      cell.armorMax = cs.armorMax;
      cell.pot = cs.pot;
      cell.potHp = cs.pot ? cs.potHp : 0;
      cell.lily = cs.lily;
      cell.lilyHp = cs.lily ? cs.lilyHp : 0;
      cell.grave = cs.grave;
      cell.craterT = cs.craterT;
      if (cs.plantId && PLANTS[cs.plantId]) {
        const plant = this.newPlant(cs.plantId, cs.r, cs.c);
        plant.hp = Math.max(1, Math.min(plant.maxHp, cs.hp));
        plant.age = 1;
        cell.plant = plant;
        cell.plantId = cs.plantId;
        this.plants.push(plant);
      }
    }
    if (save.mowers.length > 0) {
      for (let r = 0; r < this.geom.rows; r++) {
        this.mowers[r] = this.loc !== "roof" && save.mowers[r] === true && this.enabledRows.includes(r);
      }
    }
    const maxSlots = Math.max(1, this.seeds.length);
    const deck = save.deck.filter((id) => PLANTS[id] && this.unlocked.includes(id)).slice(0, maxSlots);
    if (deck.length > 0) this.seeds = deck.map((id) => ({ id, cd: 0, cdMax: 0 }));
    this.message = `Выживание: этап ${this.survivalStage + 1} — защита восстановлена!`;
    this.messageT = 3.2;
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
    if (!music.inGame) music.fadeOutForGame();
    sound.fadeInLevel();
    this.raf = requestAnimationFrame(this.loop);
  }

  public stop(): void {
    cancelAnimationFrame(this.raf);
    sound.fadeOutLevel();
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

  private collectSunsAt(x: number, y: number, radius: number): boolean {
    let hit = false;
    for (const s of this.suns) {
      if (!s.dead && (s.state ?? "idle") !== "collect" && Math.hypot(s.x - x, s.y - y) < radius) {
        s.state = "collect";
        s.collectT = 0;
        s.sx = s.x;
        s.sy = s.y;
        s.scale = s.scale ?? 1;
        if (!hit) {
          if (s.isCoin) sound.coinCollect();
          else sound.sun();
        }
        hit = true;
      }
    }
    return hit;
  }

  public pointer(x: number, y: number, down: boolean, button = 0, isTouch = false): void {
    if (isTouch) this.touchMode = true;
    this.mouse.x = x;
    this.mouse.y = y;

    if (!down) {
      if (this.state !== "play" || this.flow.phase !== "play" || this.paused || this.survivalPause) return;
      if ((this.dragPlantId || this.dragShovel || this.dragSwipeCollect) && !this.dragMoved) {
        if (Math.hypot(x - this.dragStart.x, y - this.dragStart.y) > 16 || (this.dragPlantId && y > 136)) {
          this.dragMoved = true;
          if (this.dragPlantId) {
            this.selected = this.dragPlantId;
            this.shovelActive = false;
          } else if (this.dragShovel) {
            this.shovelActive = true;
            this.selected = null;
          }
        }
      }
      if (this.dragSwipeCollect) {
        this.collectSunsAt(x, y, isTouch || this.touchMode ? 82 : 56);
      }
      return;
    }

    if (this.state !== "play" || this.flow.phase !== "play") return;
    sound.resume();

    if (button === 2) {
      this.selected = null;
      this.shovelActive = false;
      this.dragPlantId = null;
      this.dragShovel = false;
      this.dragSwipeCollect = false;
      return;
    }

    // Кнопка паузы (низ слева, вне лотка) — работает и на паузе
    if (x >= 14 && x <= 164 && y >= 846 && y <= 892) {
      this.togglePause();
      return;
    }
    if (this.paused || this.survivalPause) return;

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
    if (y >= 72 && y <= 114) {
      if (x >= 1370 && x <= 1578) {
        music.toggleMute();
        if (!music.muted) sound.sun();
        return;
      }
    }

    // Collect sun orbs: на тач-экранах увеличенный хитбокс (82 px) + свайп-сбор
    if (this.collectSunsAt(x, y, isTouch || this.touchMode ? 82 : 56)) {
      this.dragSwipeCollect = true;
      return;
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
      const was = this.shovelActive;
      this.shovelActive = true;
      this.selected = null;
      this.dragShovel = true;
      this.dragWasShovel = was;
      this.dragPlantId = null;
      this.dragMoved = false;
      this.dragStart = { x, y };
      sound.plant();
      return;
    }

    // Seed cards bar (тап или перетаскивание пальцем с карточки на грядку)
    if (y <= 136) {
      const cw = this.cardWidth();
      const sx = this.cardStartX();
      for (let i = 0; i < this.seeds.length; i++) {
        const cx = sx + i * cw;
        if (x >= cx && x <= cx + cw - 6) {
          const slot = this.seeds[i];
          if (slot && slot.cd <= 0) {
            const was = this.selected === slot.id;
            this.shovelActive = false;
            this.selected = slot.id;
            this.dragPlantId = slot.id;
            this.dragWasSelected = was;
            this.dragShovel = false;
            this.dragMoved = false;
            this.dragStart = { x, y };
            sound.plant();
          } else if (!slot) {
            this.selected = null;
            this.dragPlantId = null;
          }
          return;
        }
      }
      return;
    }

    const r = this.rowAt(y, x);
    const c = this.colAt(x);
    if (r < 0 || r >= this.geom.rows || c < 0 || c >= GRID_COLS) {
      if (isTouch || this.touchMode) this.dragSwipeCollect = true;
      return;
    }
    if (!this.shovelActive && this.selected && !this.enabledRows.includes(r)) {
      this.float(cellCenterX(this.geom, c), rowFootY(this.geom, r) - 40, "Ряд закрыт сугробом", "#FF8A80");
      return;
    }

    if (this.shovelActive) {
      this.tryDig(r, c);
      return;
    }
    if (!this.selected) {
      if (isTouch || this.touchMode) this.dragSwipeCollect = true;
      return;
    }
    this.tryPlace(this.selected, r, c);
  }

  public pointerUp(x: number, y: number, isTouch = false): void {
    if (isTouch) this.touchMode = true;
    const wasPlantId = this.dragPlantId;
    const wasSelected = this.dragWasSelected;
    const wasShovel = this.dragShovel;
    const wasShovelSel = this.dragWasShovel;
    const moved = this.dragMoved;
    this.dragPlantId = null;
    this.dragWasSelected = false;
    this.dragShovel = false;
    this.dragWasShovel = false;
    this.dragSwipeCollect = false;
    this.dragMoved = false;

    if (this.state === "play" && this.flow.phase === "play" && !this.paused && !this.survivalPause) {
      if (wasPlantId) {
        if (moved && y > 136) {
          const r = this.rowAt(y, x);
          const c = this.colAt(x);
          if (r >= 0 && r < this.geom.rows && c >= 0 && c < GRID_COLS) {
            if (!this.enabledRows.includes(r)) {
              this.float(cellCenterX(this.geom, c), rowFootY(this.geom, r) - 40, "Ряд закрыт сугробом", "#FF8A80");
            } else {
              this.selected = wasPlantId;
              this.tryPlace(wasPlantId, r, c);
            }
          }
        } else if (!moved && wasSelected) {
          this.selected = null;
        }
      } else if (wasShovel) {
        if (moved && y > 136) {
          const r = this.rowAt(y, x);
          const c = this.colAt(x);
          if (r >= 0 && r < this.geom.rows && c >= 0 && c < GRID_COLS) {
            this.tryDig(r, c);
          }
        } else if (!moved && wasShovelSel) {
          this.shovelActive = false;
        }
      }
    }

    if (isTouch || this.touchMode) {
      this.mouse.x = -1000;
      this.mouse.y = -1000;
    }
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
      rot: 0,
      vrot: 14,
      bounces: 1,
      bowl: true,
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
      if (cell.plant && isSleeping(cell.plant.def, this.loc) && cell.plant.state !== "waking" && cell.plant.state !== "awake") {
        // Кофе-боб мягко спускается на спящий гриб 0.8 с и будит его (анимация — coffeeFx)
        cell.plant.state = "waking";
        cell.plant.stateT = TIMINGS.plants.coffeeWakeSec;
        this.coffeeFx.push({ x: px, y: py - 34, t: 0, dur: TIMINGS.plants.coffeeWakeSec });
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
      // Могилоед садится на сугроб и грызёт его 3.5 с, затем оставляет +25 солнца (ТЗ §4.5)
      const created = this.newPlant("grave_buster", r, c);
      created.graveT = TIMINGS.plants.graveBusterSec;
      created.state = "grave";
      cell.plant = created;
      cell.plantId = "grave_buster";
      this.plants.push(created);
      this.consume(slot, def);
      this.selected = null;
      sound.plant();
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
      created.spinT = PLANT_ANIM.bloverSpinSec;
      this.burst(px, py, "#E1F5FE", 22);
      for (let rr = 0; rr < this.geom.rows; rr++) {
        this.particles.emitCustom(
          { kind: "leaf", count: [2, 2], vx: [-520, -320], vy: [-30, 30], gravity: 0, size: [5, 9], life: [0.6, 0.9], colors: ["#E1F5FE", "#FFFFFF"] },
          this.geom.gridX + this.geom.gridW * 0.6 + rr * 60,
          rowFootY(this.geom, rr) - 60,
          2
        );
      }
    }
    if (plantId === "ice_shroom") {
      this.freezeAll(TIMINGS.zombie.freezeSec, TIMINGS.zombie.freezeSlowSec);
      sound.freeze();
      this.frostT = 0.55;
      this.screenShake = Math.max(this.screenShake, 4);
      for (let r2 = 0; r2 < this.geom.rows; r2++) {
        for (let c2 = 0; c2 < GRID_COLS; c2 += 2) {
          this.particles.emit("frost", cellCenterX(this.geom, c2), rowFootY(this.geom, r2) - 50, 0.5);
        }
      }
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

  /** Редкий дроп монеты с погибшего зомби: 2 % с обычного, 12 % с босса/гиганта. */
  private maybeDropCoin(z: ZombieInstance): void {
    const boss = !!z.def.smash || (z.def.scale ?? 1) >= 1.35;
    const chance = boss ? 0.12 : 0.02;
    if (Math.random() >= chance) return;
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
    this.spawnCoin(z.x, fy - 10, boss ? 50 : 10, (Math.random() - 0.5) * 90);
    this.particles.emit("spark_burst", z.x, fy - 40, 0.6);
  }

  /** Монетка (солнце-орб с isCoin): выпрыгивает, отскакивает и лежит до клика. */
  private spawnCoin(x: number, groundY: number, value: number, vx: number): void {
    this.suns.push({
      x,
      y: groundY - 44,
      sx: x,
      sy: groundY - 44,
      ty: groundY - 6,
      vx,
      vy: -180,
      g: TIMINGS.sun.jumpGravity,
      value,
      life: 12,
      state: "drop",
      collectT: 0,
      scale: 1,
      fromSky: false,
      isCoin: true,
    });
  }

  private persistCoins(): void {
    try {
      const prog = loadProgress();
      if (prog.coins !== this.coins) {
        prog.coins = this.coins;
        saveProgress(prog);
      }
    } catch {
      // прогресс не критичен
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
      age: 0,
      muzzle: 0,
      recoilQueue: [],
      scare: 0,
      throwT: 0,
      nextButter: id === "kernel_pult" ? Math.random() < 0.28 : false,
      popT: 0,
      landT: 0,
      gulpT: 0,
      wasChewing: false,
      chewCrumbT: 0,
      zzzT: Math.random() * 1.2,
      bounceT: 0,
      lungeT: 0,
      spinT: 0,
      grimaceT: 0,
      graveT: 0,
      crumbT: 0,
      glow: 0,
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
    return !isDeadOrDying(z.state);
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

  /** Ледяной след саней: расширяет полосу по ряду, пока сани идут влево. */
  private addIceTrail(r: number, x: number): void {
    if (r < 0 || r >= this.geom.rows) return;
    const tr = this.iceTrails[r];
    if (!tr) {
      this.iceTrails[r] = { L: x - 34, R: x + 34, alpha: 0.8, melt: 0 };
      return;
    }
    tr.L = Math.min(tr.L, x - 34);
    tr.R = Math.max(tr.R, x + 34);
    tr.alpha = Math.min(0.85, tr.alpha + 0.05);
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
      animT: Math.random() * 0.6,
      eatPhase: 0,
      stateDur: 0,
      smashCd: 0,
      impThrown: false,
      fxT: 0,
      prevWalkSin: 0,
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
      const prevStage = armorStage(z.armor, z.maxArmor);
      const taken = Math.min(z.armor, rem);
      z.armor -= taken;
      if (z.armor <= 0) {
        this.spawnDebris("debris_tray", z.x - 18 * sc, fy - 62 * sc, fy - 4, -55, -160, -5.5, 62 * sc, 1.45);
        this.burst(z.x, fy - 48, "#B0BEC5", 12);
        this.particles.emit("spark_burst", z.x - 12 * sc, fy - 64 * sc, 1);
        sound.clang();
      } else {
        this.armorHitFx(z, fy, sc, prevStage);
      }
      z.flash = 0.1;
      return;
    }

    if (z.armor > 0 && !friendlyFire) {
      const prevStage = armorStage(z.armor, z.maxArmor);
      const taken = Math.min(z.armor, rem);
      z.armor -= taken;
      rem -= taken;
      if (z.armor > 0) {
        this.armorHitFx(z, fy, sc, prevStage);
      } else if (z.def.id === "boss_sushki") {
        this.particles.emit("sushki_crumbs", z.x, fy - 70 * sc, 1.6);
        sound.sushki();
      } else if (z.def.id === "boss_bucket_pot") {
        this.spawnDebris("debris_pot", z.x, fy - 115 * sc, fy - 4, 48, -195, 6.2, 58 * sc, 1.45);
        this.particles.emit("spark_burst", z.x, fy - 100 * sc, 1.2);
        sound.clang();
      } else if (z.def.id === "boss_tray_shield") {
        this.spawnDebris("debris_tray", z.x - 18 * sc, fy - 62 * sc, fy - 4, -55, -160, -5.5, 62 * sc, 1.45);
        this.particles.emit("spark_burst", z.x - 14 * sc, fy - 62 * sc, 1.2);
        sound.clang();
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

  /** Крошки/искры при ударе по броне; при смене стадии _d1/_d2 — заметный всплеск и звон. */
  private armorHitFx(z: ZombieInstance, fy: number, sc: number, prevStage: string): void {
    const stage = armorStage(Math.max(0, z.armor), z.maxArmor);
    const metal = z.def.id !== "boss_sushki";
    if (stage !== prevStage) {
      if (z.def.id === "boss_sushki") {
        this.particles.emit("sushki_crumbs", z.x - 4 * sc, fy - 86 * sc, 1.1);
      } else {
        this.particles.emit("spark_burst", z.x - 10 * sc, fy - 72 * sc, 0.9);
        this.particles.emit("stone_crumbs", z.x - 10 * sc, fy - 80 * sc, 0.6);
      }
      sound.armorHit(metal);
      z.flash = 0.12;
    } else if (Math.random() < 0.55) {
      if (z.def.id === "boss_sushki") this.particles.emit("sushki_crumbs", z.x - 6 * sc, fy - 84 * sc, 0.3);
      else this.particles.emit("spark_burst", z.x - 6 * sc, fy - 70 * sc, 0.32);
      sound.armorHit(metal);
    }
  }

  private startZombieDying(z: ZombieInstance): void {
    if (!this.isZombieAlive(z)) return;
    const sc = z.def.scale ?? 1;
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
    z.state = "dying";
    z.stateT = TIMINGS.zombie.dyingSec;
    z.stateDur = TIMINGS.zombie.dyingSec;
    if (!z.headLost) {
      z.headLost = true;
      this.spawnDebris("zombie_head", z.x, fy - 110 * sc, fy - 8, 68, -235, 7.2, 68 * sc, 1.55);
      sound.limbDrop();
    }
    this.maybeDropCoin(z);
  }

  /** Сгорание от Перца: 0.45 с обугленный boss_ash с моргающими глазами → 0.45 с хлопья (ТЗ §13.4). */
  private startZombieAsh(z: ZombieInstance): void {
    if (!this.isZombieAlive(z)) return;
    z.state = "ash";
    z.stateT = ASH_TOTAL_SEC;
    z.stateDur = ASH_TOTAL_SEC;
    z.hp = 0;
    z.armor = 0;
    z.armLost = true;
    z.headLost = true;
    z.impThrown = true;
    z.fxT = 0;
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
    this.particles.emit("fire_embers", z.x, fy - 60, 1);
    sound.ashBurn();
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
    z.stateDur = 0.5;
    z.mowedVx = 280 + Math.random() * 140;
    z.mowedVy = -260;
    z.mowedOffsetY = 0;
    z.mowedRot = 0;
    this.burst(z.x, fy - 42, "#FFFFFF", 12, 180);
    sound.chomp(true);
  }

  private killZombie(z: ZombieInstance): void {
    const idx = this.zombies.indexOf(z);
    if (idx < 0) return;
    this.zombies.splice(idx, 1);
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
    this.maybeDropCoin(z);
    this.burst(z.x, fy - 36, "#9BE7FF", 10, 110);
  }

  /** Удар гиганта после замаха 0.45 с: расплющивает растение, встряска экрана 8. */
  private applySmashHit(z: ZombieInstance, fy: number, sc: number): void {
    const hitCol = this.colAt(z.x - 18 * sc);
    let hx = z.x - 30 * sc;
    if (hitCol >= 0 && hitCol < GRID_COLS) {
      const cell = this.grid[z.r][hitCol];
      hx = cellCenterX(this.geom, hitCol);
      if (cell.armor > 0) {
        cell.armor = 0;
        this.burst(hx, fy - 36, "#FF8C42", 12);
      }
      if (cell.plant) {
        this.burst(hx, fy - 36, "#FF8A80", 16);
        cell.plant.hp = 0;
        cell.plant = null;
        cell.plantId = null;
      }
      if (cell.lily) {
        cell.lily = false;
        cell.lilyHp = 0;
      }
      if (cell.pot) {
        cell.pot = false;
        cell.potHp = 0;
      }
    }
    this.screenShake = Math.max(this.screenShake, 8);
    this.shockwaves.push({ x: hx, y: fy - 16, t: 0, dur: 0.35, r: this.geom.cellW * 1.35, color: "#FFFFFF" });
    this.particles.emit("snow_shatter", hx, fy - 14, 0.7);
    sound.gargantuarSmash();
  }

  /** Мега-BOSS бросает мини-импа по параболе 0.72 с (g = 1100), цель клампится у дома. */
  private throwImp(z: ZombieInstance): void {
    const sc = z.def.scale ?? 1;
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
    const sx = z.x - 26 * sc;
    const sy = fy - 120 * sc;
    const rawTx = this.geom.gridX + this.geom.cellW * (0.6 + Math.random() * 2.2);
    const tx = clampImpTargetX(rawTx, this.geom.gridX, this.geom.cellW);
    const ty = rowFootY(this.geom, z.r);
    const dur = TIMINGS.gargantuar.impFlightSec;
    const g = TIMINGS.gargantuar.impGravity;
    const launch = impLaunch(sx, sy, tx, ty, dur, g);
    this.projs.push({
      x: sx,
      y: sy,
      sx,
      sy,
      tx,
      ty,
      vx: launch.vx,
      vy: launch.vy,
      grav: g,
      dmg: 0,
      r: z.r,
      kind: "imp",
      t: 0,
      dur,
      pierce: false,
      aoe: false,
      rot: 0,
      vrot: 6.5,
    });
    this.particles.emit("steam", sx, sy, 0.6);
    sound.impThrow();
  }

  private loop(now: number): void {
    const rawDt = Math.min(MAX_RAW_DT_SEC, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    music.tick(rawDt);
    if (!this.paused && !this.survivalPause && this.state === "play") {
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
        this.skyT = skySunInterval(this.skySunsCount, TIMINGS.sun.skyBaseSec, TIMINGS.sun.skyStepSec, TIMINGS.sun.skyMaxSec);
        const sx = this.geom.gridX + 60 + Math.random() * (this.geom.gridW - 120);
        const ty = this.geom.gridY + 70 + Math.random() * (this.geom.gridH - 140);
        this.suns.push({
          x: sx,
          y: -30,
          sx,
          sy: -30,
          ty,
          value: TIMINGS.sun.skyValue,
          life: TIMINGS.sun.skyLifetimeSec,
          state: "drop",
          collectT: 0,
          scale: 1,
          fromSky: true,
        });
      }
    }

    // Солнце (ТЗ §8.2): небесное плавно опускается с покачиванием; солнцегриб/подсолнух —
    // выпрыгивает по параболе в сторону с отскоком; собранное — летит дугой в банк.
    for (const s of this.suns) {
      if (s.dead) continue;
      const state = s.state ?? "idle";
      if (state === "collect") {
        s.collectT = (s.collectT ?? 0) + dt;
        const u = Math.min(1, s.collectT / TIMINGS.sun.collectFlightSec);
        const pos = sunCollectPos(s.sx ?? s.x, s.sy ?? s.y, u);
        s.x = pos.x;
        s.y = pos.y;
        s.scale = pos.scale;
        if (u >= 1) {
          s.dead = true;
          if (s.isCoin) {
            this.score += s.value;
            this.coins += s.value;
            this.persistCoins();
            this.float(92, 96, `+${s.value} монет`, "#FFD54F");
          } else {
            this.sun += s.value;
            this.sunBankFlash = 0.25;
            this.float(92, 96, `+${s.value}`, "#FFD54F");
          }
        }
        continue;
      }
      if (state === "drop") {
        if (s.fromSky) {
          s.y += 88 * dt;
          s.x = (s.sx ?? s.x) + Math.sin((this.time + s.y * 0.01) * 2.4) * 10;
          if (s.y >= s.ty) {
            s.y = s.ty;
            s.state = "idle";
          }
        } else {
          s.vy = (s.vy ?? 0) + (s.g ?? TIMINGS.sun.jumpGravity) * dt;
          s.x += (s.vx ?? 0) * dt;
          s.y += s.vy * dt;
          if (s.y >= s.ty && s.vy > 0) {
            s.y = s.ty;
            if (!s.landed) {
              s.landed = true;
              s.vy = -Math.abs(s.vy) * 0.32;
              s.vx = (s.vx ?? 0) * 0.5;
            } else {
              s.vy = 0;
              s.vx = 0;
              s.state = "idle";
            }
          }
        }
        continue;
      }
      s.life -= dt;
      if (s.life <= 0) s.dead = true;
    }
    this.suns = this.suns.filter((s) => !s.dead);

    // --- Волновой контроллер: 60%-триггер + флаговые баннеры ---
    if (this.level.id === 41) this.checkSurvivalStage();
    if (!this.survivalPause && this.waveIdx === 0 && !this.waveTracker && this.level.waves.length > 0 && this.time >= this.level.waves[0].t) {
      this.spawnWave(0);
    }
    if (this.waveTracker && !this.survivalPause) {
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
    this.frostT = Math.max(0, this.frostT - dt);
    for (const fw of this.fireWaves) fw.t += dt;
    this.fireWaves = this.fireWaves.filter((fw) => fw.t < fw.dur);
    for (const mf of this.magnetFlies) mf.t += dt;
    this.magnetFlies = this.magnetFlies.filter((mf) => mf.t < mf.dur);
    for (const cf of this.coffeeFx) cf.t += dt;
    this.coffeeFx = this.coffeeFx.filter((cf) => cf.t < cf.dur);
    for (const sw of this.shockwaves) sw.t += dt;
    this.shockwaves = this.shockwaves.filter((sw) => sw.t < sw.dur);
    for (let r = 0; r < this.iceTrails.length; r++) {
      const tr = this.iceTrails[r];
      if (!tr) continue;
      if (tr.melt > 0) tr.melt += dt;
      tr.alpha -= dt * (tr.melt > 0 ? 0.9 : 0.008);
      if (tr.alpha <= 0) this.iceTrails[r] = null;
    }

    this.updatePlants(dt);
    this.updateZombies(dt);
    this.updateProjectiles(dt);
    this.updateParticles(dt);
    this.particles.update(dt);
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
    const size = Math.min(this.geom.cellW, this.geom.cellH) + 18;
    for (const p of this.plants) {
      if (p.hp <= 0) {
        const cell = this.grid[p.r][p.c];
        if (cell.plant === p) {
          cell.plant = null;
          cell.plantId = null;
        }
        continue;
      }
      p.age += dt;
      p.t -= dt;
      p.stun = Math.max(0, p.stun - dt);
      p.recoil = Math.max(0, p.recoil - dt * 4);
      p.muzzle = Math.max(0, p.muzzle - dt / PLANT_ANIM.muzzleFlashSec);
      if (p.biteT !== undefined && p.biteT > 0) p.biteT = Math.max(0, p.biteT - dt);
      if (p.landT > 0) p.landT = Math.max(0, p.landT - dt);
      if (p.gulpT > 0) p.gulpT = Math.max(0, p.gulpT - dt);
      if (p.bounceT > 0) p.bounceT = Math.max(0, p.bounceT - dt);
      if (p.lungeT > 0) p.lungeT = Math.max(0, p.lungeT - dt);
      if (p.grimaceT > 0) p.grimaceT = Math.max(0, p.grimaceT - dt);
      if (p.popT > 0) p.popT = Math.max(0, p.popT - dt);
      // очередь микро-отдач очередей (repeater / gatling_pea / split_pea)
      for (let i = p.recoilQueue.length - 1; i >= 0; i--) {
        p.recoilQueue[i] -= dt;
        if (p.recoilQueue[i] <= 0) {
          p.recoilQueue.splice(i, 1);
          p.recoil = Math.max(p.recoil, 0.85);
          p.muzzle = 1;
          sound.shoot();
        }
      }
      // Жевание Пса: крошки каждые 1.1 с, финальный «глоток» в конце chewSec
      if (p.wasChewing || p.chew > 0) {
        const before = p.chew;
        if (p.chew > 0) p.chew = Math.max(0, p.chew - dt);
        const cpx = cellCenterX(this.geom, p.c);
        const cfy = rowFootY(this.geom, p.r);
        if (before > 0 && p.chew <= 0) {
          p.gulpT = PLANT_ANIM.dogGulpSec;
          p.wasChewing = false;
          this.particles.emit("sushki_crumbs", cpx + 26, cfy - 46, 0.7);
          sound.chomp(false);
        } else if (p.chew > 0) {
          p.chewCrumbT -= dt;
          if (p.chewCrumbT <= 0) {
            p.chewCrumbT = 1.1;
            this.particles.emit("plant_bite", cpx + 30, cfy - 44, 1);
            this.burst(cpx + 26, cfy - 44, "#FFD54F", 2, 60);
          }
        }
      }
      // Страх трусливого гриба: плавный 0..1 (сжимается, приседает, дрожит)
      if (p.id === "scaredy_shroom") {
        const spx = cellCenterX(this.geom, p.c);
        const near = this.zombies.some(
          (z) => this.isZombieAlive(z) && !z.hypno && z.r === p.r && z.x > spx - 10 && z.x < spx + 2 * this.geom.cellW
        );
        p.hidden = near;
        p.scare = Math.max(0, Math.min(1, p.scare + (near ? dt : -dt) / 0.18));
      }
      // Катапульта в фазе throw: релиз снаряда на 0.07 с, возврат ложки пружиной до 0.28 с
      if (p.state === "throw" && p.pending) {
        p.throwT = Math.max(0, p.throwT - dt);
        const elapsed = PLANT_ANIM.catapultThrowTotalSec - p.throwT;
        if (!p.pending.released && elapsed >= PLANT_ANIM.catapultThrowSec) {
          p.pending.released = true;
          this.launchLob(p, p.def, p.pending.isButter, p.pending.isMelon);
        }
        if (p.throwT <= 1e-4) {
          p.state = "idle";
          p.pending = null;
        }
      }
      // Кабачок: «настораживание» → прыжок → сплющивание при ударе
      if (p.state === "squash_windup") {
        p.stateT -= dt;
        if (p.stateT <= 0) {
          p.state = "jump";
          p.stateT = TIMINGS.zombie.squashJumpSec;
        }
        continue;
      }
      if (p.state === "jump") {
        p.stateT -= dt;
        if (p.stateT <= 0) this.squashLand(p);
        continue;
      }
      // Кофе-боб будит спящий гриб мягко, за 0.8 с (спуск — в coffeeFx)
      if (p.state === "waking") {
        p.stateT -= dt;
        if (p.stateT <= 0) {
          p.def = { ...p.def, mushroom: false };
          p.state = "awake";
          p.hidden = false;
          const wpx = cellCenterX(this.geom, p.c);
          const wfy = rowFootY(this.geom, p.r);
          this.particles.emit("steam", wpx, wfy - 58, 1);
          this.particles.emit("spark_burst", wpx, wfy - 54, 0.6);
          sound.sun();
        }
        continue;
      }
      // Могилоед: 3.5 с грызёт сугроб (крошки камня), затем +25 солнца
      if (p.id === "grave_buster") {
        p.graveT -= dt;
        p.crumbT -= dt;
        const gpx = cellCenterX(this.geom, p.c);
        const gfy = rowFootY(this.geom, p.r);
        if (p.crumbT <= 0) {
          p.crumbT = 0.28;
          this.particles.emit("stone_crumbs", gpx + 6, gfy - 26, 1);
        }
        if (p.graveT <= 0) {
          this.grid[p.r][p.c].grave = false;
          const jump = sunflowerJump(Math.random(), Math.random());
          this.suns.push({
            x: gpx,
            y: gfy - 52,
            sx: gpx,
            sy: gfy - 52,
            ty: gfy - 8,
            vx: jump.vx,
            vy: jump.vy,
            g: jump.g,
            value: 25,
            life: TIMINGS.sun.plantLifetimeSec,
            state: "drop",
            collectT: 0,
            scale: 1,
            fromSky: false,
          });
          this.burst(gpx, gfy - 24, "#CFD8DC", 14, 120);
          sound.clang();
          p.hp = 0;
        }
        continue;
      }
      // Клевер: крутится, сдувает туман (fogClearT уже выставлен) и исчезает
      if (p.id === "blover" && p.spinT > 0) {
        p.spinT = Math.max(0, p.spinT - dt);
        if (p.spinT <= 0) p.hp = 0;
        continue;
      }
      if (isSleeping(p.def, this.loc)) {
        p.hidden = false;
        p.zzzT -= dt;
        if (p.zzzT <= 0) {
          p.zzzT = 1.2 + Math.random() * 0.7;
          const zpx = cellCenterX(this.geom, p.c);
          const zfy = rowFootY(this.geom, p.r);
          this.particles.emitGlyph(Math.random() < 0.5 ? "Z" : "z", zpx + 26 + Math.random() * 12, zfy - size * 0.62, 15 + Math.floor(Math.random() * 5));
        }
        continue;
      }
      // Пламя Факела: мерцающие искры
      if (p.id === "torchwood" && Math.random() < dt * 7) {
        const fpx = cellCenterX(this.geom, p.c);
        const ffy = rowFootY(this.geom, p.r);
        this.particles.emit("fire_embers", fpx + (Math.random() - 0.5) * 30, ffy - 60 - Math.random() * 22, 0.35);
      }

      const def = p.def;
      const px = cellCenterX(this.geom, p.c);
      const fy = rowFootY(this.geom, p.r) + roofSlopeOffsetY(this.loc, px, this.geom, p.r);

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
          // Солнцегриб растёт после ~120 с: малые +15 → большие +25 (+ масштаб в отрисовке)
          if (p.id === "sun_shroom") p.grown = p.age >= P.sunShroomGrowSec;
          const glowWin = TIMINGS.sun.glowSec;
          p.glow = p.t > 0 && p.t <= glowWin ? Math.min(1, (glowWin - p.t) / glowWin) : 0;
          if (p.t <= 0) {
            p.t = def.interval ?? P.sunflowerIntervalSec;
            p.glow = 0;
            let val = def.sun ?? 25;
            if (p.id === "sun_shroom") val = p.grown ? 25 : 15;
            const jump = sunflowerJump(Math.random(), Math.random());
            const startX = px + (Math.random() - 0.5) * 18;
            this.suns.push({
              x: startX,
              y: fy - 52,
              sx: startX,
              sy: fy - 52,
              ty: fy - 8,
              vx: jump.vx,
              vy: jump.vy,
              g: jump.g,
              value: val,
              life: TIMINGS.sun.plantLifetimeSec,
              state: "drop",
              collectT: 0,
              scale: 1,
              fromSky: false,
            });
            this.particles.emit("spark_burst", px, fy - 50, 0.5);
            if (p.id !== "sun_shroom" && p.id !== "sunflower") sound.sun();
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
                p.recoil = 1;
                p.muzzle = 1;
                // кольца спор 3×3 (4 импульса каждые 1.9 с)
                this.particles.emit("gloom_ring", px, fy - 46, 1);
              }
            } else {
              const maxX = px + rangeCols * this.geom.cellW;
              if (p.id === "puff_shroom") {
                const z = this.frontZombieAhead(p.r, px, 3 * this.geom.cellW);
                if (z) {
                  this.damageZombie(z, def.dmg ?? 20, false, false);
                  p.t = def.interval ?? 1.4;
                  p.recoil = 1;
                  p.muzzle = 1;
                  sound.shoot();
                  this.particles.emit("spores", z.x - 14, fy - 42, 0.4);
                }
              } else {
                const list = this.zombies.filter((z) => this.isZombieAlive(z) && !z.hypno && z.r === p.r && z.x > px - 20 && z.x <= maxX);
                if (list.length) {
                  for (const z of list) this.damageZombie(z, def.dmg ?? 20, false, true);
                  p.t = def.interval ?? 1.5;
                  p.recoil = 1;
                  p.muzzle = 1;
                  // Струя пузырей-спор: 5–7 облачков вдоль 4 клеток, пробивает поднос
                  const jet: ParticlePreset = {
                    kind: "bubble",
                    count: [7, 7],
                    vx: [240, 470],
                    vy: [-46, 26],
                    gravity: -18,
                    size: [8, 16],
                    life: [0.75, 1.05],
                    colors: ["#CE93D8", "#B388FF", "#E1BEE7"],
                  };
                  this.particles.emitCustom(jet, px + 26, fy - 46, 7);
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
                    rot: 0,
                    vrot: 0,
                    spriteId: "fume",
                  });
                }
              }
            }
          }
          break;
        }
        case "lobbed": {
          if (p.t <= 0 && p.state !== "throw") {
            const z = this.validTarget(p);
            if (z) {
              const isButter = p.id === "kernel_pult" && p.nextButter;
              if (p.id === "kernel_pult") p.nextButter = Math.random() < 0.28;
              const isMelon = p.id === "melon_pult" || p.id === "winter_melon";
              p.t = def.interval ?? 2.9;
              p.state = "throw";
              p.throwT = PLANT_ANIM.catapultThrowTotalSec;
              p.pending = { isButter, isMelon, released: false };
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
                if (this.isZombieAlive(z) && !z.hypno && z.r === p.r) {
                  // Перец обугливает всех в ряду: ash-состояние (0.45 с обугленный → 0.45 с хлопья)
                  this.startZombieAsh(z);
                }
              }
              this.screenShake = Math.max(this.screenShake, 8);
              // Волна огня и искр по всей длине ряда; ледяной след саней тает
              this.fireWaves.push({ r: p.r, t: 0, dur: 0.45 });
              const trail = this.iceTrails[p.r];
              if (trail) trail.melt = 1;
              for (let i = 0; i < 11; i++) {
                this.particles.emit("fire_wave", this.geom.gridX + (i / 10) * this.geom.gridW, rowFootY(this.geom, p.r) - 40, 0.34);
              }
              this.burst(px, fy - 40, "#FF6D00", 30, 300);
              sound.explosion();
            } else if (p.id === "doom_shroom") {
              this.explodeArea(px, fy - 30, 2, 2, def.dmg ?? 1800, "#7C4DFF");
              // Выжженные кратеры 5×5 на 90 с (ТЗ §14.2)
              for (let rr = Math.max(0, p.r - 2); rr <= Math.min(this.geom.rows - 1, p.r + 2); rr++) {
                for (let cc = Math.max(0, p.c - 2); cc <= Math.min(GRID_COLS - 1, p.c + 2); cc++) {
                  this.grid[rr][cc].craterT = TIMINGS.defense.craterSec;
                }
              }
              this.shockwaves.push({ x: px, y: fy - 30, t: 0, dur: 0.55, r: this.geom.cellW * 3.1, color: "#B388FF" });
              this.screenShake = Math.max(this.screenShake, 16);
            } else if (p.id === "cherry_bomb") {
              this.explodeArea(px, fy - 30, 1, 1, def.dmg ?? 1800, "#FF5252");
              this.shockwaves.push({ x: px, y: fy - 30, t: 0, dur: 0.45, r: this.geom.cellW * 1.8, color: "#FF5252" });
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
              p.popT = PLANT_ANIM.minePopSec;
              this.particles.emit("mine_dirt", px, fy - 10, 0.8);
              this.burst(px, fy - 18, "#FFE082", 6, 70);
              sound.plant();
            }
            break;
          }
          for (const z of this.zombies) {
            if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && Math.abs(z.x - px) < 62) {
              this.explodeArea(px, fy - 30, 1, 1, 1800, "#FFB74D");
              this.shockwaves.push({ x: px, y: fy - 24, t: 0, dur: 0.4, r: this.geom.cellW * 1.5, color: "#FFB74D" });
              p.hp = 0;
              break;
            }
          }
          break;
        }
        case "squash":
          if (p.state === "idle") {
            for (const z of this.zombies) {
              if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && Math.abs(z.x - px) < this.geom.cellW * 0.72) {
                p.state = "squash_windup";
                p.stateT = TIMINGS.plants.squashWindupSec;
                break;
              }
            }
          }
          break;
        case "kelp": {
          if (p.state === "grabbing") {
            p.stateT -= dt;
            p.crumbT -= dt;
            const z = this.zombies.find((m) => m.state === "tangled" && m.tangledKelp && m.r === p.r);
            if (z && p.crumbT <= 0) {
              p.crumbT = 0.2;
              this.particles.emit("water_splash", z.x, rowFootY(this.geom, z.r) - 12, 0.35);
            }
            if (p.stateT <= 0) p.hp = 0;
            break;
          }
          for (const z of this.zombies) {
            if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && Math.abs(z.x - px) < this.geom.cellW * 0.6 && z.state !== "tangled") {
              if (z.def.smash) {
                this.damageZombie(z, 1800, false, true);
                this.particles.emit("water_splash", z.x, fy - 20, 1);
                p.hp = 0;
              } else {
                z.state = "tangled";
                z.stateT = TIMINGS.plants.tangleKelpSec;
                z.tangledKelp = true;
                p.state = "grabbing";
                p.stateT = TIMINGS.plants.tangleKelpSec;
                p.crumbT = 0;
                this.particles.emit("water_splash", z.x, fy - 24, 1);
                sound.plantWater();
              }
              break;
            }
          }
          break;
        }
        case "spike":
          if (p.t <= 0) {
            let hitSled = false;
            for (const z of this.zombies) {
              if (this.isZombieAlive(z) && !z.hypno && z.r === p.r && Math.abs(z.x - px) < this.geom.cellW * 0.55 && z.sled) {
                z.sled = false;
                this.burst(z.x, fy - 20, "#B3E5FC", 14);
                this.particles.emit("snow_shatter", z.x, fy - 20, 0.6);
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
              const pyM = fy - 54;
              if (z.armor > 0) {
                const sprite = z.def.id === "boss_bucket_pot" ? "debris_pot" : "debris_tray";
                const yOff = z.def.id === "boss_bucket_pot" ? -108 : -62;
                // Металл отрывается и летит по кривой к Магниту за 0.45 с
                this.magnetFlies.push({
                  x: z.x,
                  y: zFy + yOff,
                  sx: z.x,
                  sy: zFy + yOff,
                  tx: px,
                  ty: pyM,
                  t: 0,
                  dur: TIMINGS.plants.magnetArmorFlySec,
                  sprite,
                  size: z.def.id === "boss_bucket_pot" ? 62 : 58,
                });
                z.armor = 0;
                sound.clang();
              }
              if (z.def.id === "boss_cola") {
                z.colaDone = true;
                z.def = { ...z.def, metal: false };
              }
              this.particles.emit("spark_burst", px + 22, pyM, 1.2);
              this.burst(z.x, zFy - 64, "#90A4AE", 10);
              p.t = TIMINGS.plants.magnetCdSec;
              p.lungeT = PLANT_ANIM.magnetLungeSec;
              sound.magnetPull();
            }
          }
          break;
        case "marigold": {
          const glowWin = TIMINGS.sun.glowSec;
          p.glow = p.t > 0 && p.t <= glowWin ? Math.min(1, (glowWin - p.t) / glowWin) : 0;
          if (p.t <= 0) {
            p.t =
              TIMINGS.plants.marigoldMinSec +
              Math.random() * (TIMINGS.plants.marigoldMaxSec - TIMINGS.plants.marigoldMinSec);
            p.glow = 0;
            const coinX = px + (Math.random() < 0.5 ? -1 : 1) * (30 + Math.random() * 26);
            this.suns.push({
              x: coinX,
              y: fy - 46,
              sx: coinX,
              sy: fy - 46,
              ty: fy - 10,
              vx: (coinX - px) * 1.5,
              vy: -170,
              g: 420,
              value: 10,
              life: 10,
              state: "drop",
              collectT: 0,
              scale: 1,
              fromSky: false,
              isCoin: true,
            });
            this.particles.emit("spark_burst", px, fy - 50, 0.6);
            sound.sun();
          }
          break;
        }
      }
    }
    this.plants = this.plants.filter((p) => p.hp > 0);
  }

  /** Запуск навесного снаряда в момент релиза катапульты (баллистика + упреждение + уклон крыши). */
  private launchLob(p: PlantInstance, def: PlantDef, isButter: boolean, isMelon: boolean): void {
    const px = cellCenterX(this.geom, p.c);
    const potLift = this.grid[p.r]?.[p.c]?.pot ? -36 : 0;
    const fy = rowFootY(this.geom, p.r) + roofSlopeOffsetY(this.loc, px, this.geom, p.r) + potLift;
    const z = this.validTarget(p);
    if (!z) return;
    const isWinter = p.id === "winter_melon";
    const txStart = z.x + (isMelon ? 18 : 0);
    const groundZ = rowFootY(this.geom, z.r);
    const slopeZ = roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
    const t0 = lobFlightTime(px, txStart);
    // Упреждение: зомби идёт влево со скоростью spd px/с
    const zSpeed = zombieSpeedPxPerSec(z.def.speed, this.geom.cellW, z.secPerCell) * (z.slow > 0 ? TIMINGS.zombie.slowFactor : 1);
    const leadX = Math.max(this.geom.gridX - 16, txStart - zSpeed * t0 * 0.85);
    const groundY = groundZ + roofSlopeOffsetY(this.loc, leadX, this.geom, z.r);
    const tx = leadX;
    const ty = groundY - 42;
    const sx = px + 8;
    const sy = fy - 58;
    const sol = solveLob(sx, sy, tx, ty);
    this.projs.push({
      x: sx,
      y: sy,
      sx,
      sy,
      tx,
      ty,
      vx: sol.vx,
      vy: sol.vy0,
      dmg: isButter ? 40 : def.dmg ?? 40,
      r: p.r,
      kind: "lob",
      t: 0,
      dur: sol.tFlight,
      area: isMelon ? 0.9 * this.geom.cellW : 0,
      freeze: 0,
      slow: isWinter ? TIMINGS.zombie.winterMelonSlowSec : 0,
      butter: isButter ? TIMINGS.zombie.butterSec : 0,
      target: isMelon ? null : z,
      pierce: true,
      aoe: isMelon,
      rot: 0,
      vrot: p.id === "cabbage_pult" ? 6.5 : isMelon ? 5 : 8,
      grav: sol.g,
      arcH: sol.arcH,
      groundY: groundZ + slopeZ,
      spriteId: isWinter ? "winter_melon_proj" : isButter ? "butter" : p.id === "kernel_pult" ? "kernel" : isMelon ? "melon" : "cabbage",
    });
    this.particles.emitCustom(
      { kind: "smoke", count: [3, 3], vx: [-70, -20], vy: [-60, -20], gravity: -40, size: [6, 10], life: [0.25, 0.4], colors: ["#FFFFFF", "#ECEFF1"] },
      sx,
      sy,
      3
    );
    sound.lob();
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
      // hidden/scare выставляются плавно в updatePlants; здесь только проверка «не стрелять»
      if (p.hidden) return;
    }
    if (p.t > 0) return;

    if (p.id === "cattail") {
      const z = this.zombies.find((m) => this.isZombieAlive(m) && !m.hypno);
      if (z) {
        p.t = def.interval ?? 1.5;
        p.recoil = 1;
        p.muzzle = 1;
        // Кошкохвост выпускает 2 самонаводящихся шипа с интервалом 0.15 с
        for (let i = 0; i < 2; i++) {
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
            t: -i * 0.15,
            dur: 99,
            target: z,
            pierce: false,
            aoe: false,
            rot: 0,
            vrot: 0,
          });
        }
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
    p.muzzle = 1;
    p.hidden = false;
    const shots = def.shots ?? 1;
    const shotGap = p.id === "gatling_pea" ? TIMINGS.plants.gatlingShotGapSec : TIMINGS.plants.repeaterShotGapSec;
    const isSnow = p.id === "snow_pea";

    const potLift = this.grid[p.r]?.[p.c]?.pot ? -40 : 0;
    const fireRow = (row: number, dy: number, delay: number, dir = 1) => {
      const shootY = rowFootY(this.geom, row) - 62 + roofSlopeOffsetY(this.loc, px, this.geom, row) + potLift + dy;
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
        rot: 0,
        vrot: 0,
      });
    };

    if (note === "three") {
      for (const dr of [-1, 0, 1]) {
        const rr = p.r + dr;
        if (rr >= 0 && rr < this.geom.rows) fireRow(rr, 0, 0);
      }
    } else if (note === "split") {
      // 1 горошина вперёд + 2 назад; отдача: основной импульс + микро-отдача на второй задний выстрел
      fireRow(p.r, 0, 0, 1);
      fireRow(p.r, -8, 0, -1);
      fireRow(p.r, 8, 0.08, -1);
      p.recoilQueue.push(0.08);
    } else if (note === "star") {
      // Классические 5 лучей PvZ: назад, вверх, вниз, два диагональных вперёд (ТЗ §14.1)
      const dirs: [number, number][] = [
        [-1, 0],
        [0, 1],
        [0, -1],
        [0.85, -0.5],
        [0.85, 0.5],
      ];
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
          rot: 0,
          vrot: 9,
        });
      }
    } else {
      // Очереди repeater (2 × 0.14 с) и gatling_pea (4 × 0.10 с) с микро-отдачей на каждый выстрел
      for (let i = 0; i < shots; i++) {
        fireRow(p.r, 0, i * shotGap);
        if (i > 0) p.recoilQueue.push(i * shotGap);
      }
    }
    // Лёгкое облачко у дула
    this.particles.emitCustom(
      { kind: "smoke", count: [2, 2], vx: [40, 90], vy: [-30, 0], gravity: -30, size: [4, 7], life: [0.18, 0.3], colors: ["#FFFFFF", "#DCEDC8"] },
      px + 36,
      fy - 58,
      2
    );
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
          p.wasChewing = true;
          p.chewCrumbT = 0;
          this.particles.emit("sushki_crumbs", z.x, fy - 52, 1);
          this.float(px, fy - 90, "ХРУСЬ!", "#FFD54F");
          this.burst(z.x, fy - 42, "#FFD54F", 10);
        } else {
          this.burst(z.x, fy - 42, "#FFFFFF", 14);
          this.particles.emit("plant_bite", z.x, fy - 42, 1.4);
          this.killZombie(z);
          sound.chomp(true);
          p.chew = p.def.chewSec ?? TIMINGS.plants.chomperChewSec;
          p.wasChewing = true;
          p.chewCrumbT = 0;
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
    this.particles.emit("ballistic_splash", px, fy - 20, 1.6);
    this.shockwaves.push({ x: px, y: fy - 20, t: 0, dur: 0.4, r: this.geom.cellW * 1.35, color: "#C5E1A5" });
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
    this.particles.emit("explosion_wave", x, y, 1);
    this.particles.emit("fire_embers", x, y, 1);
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
      const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
      const sc = z.def.scale ?? 1;
      if (z.state === "ash") {
        z.stateT -= dt;
        z.fxT -= dt;
        const elapsed = ASH_TOTAL_SEC - z.stateT;
        if (elapsed >= ASH_CHARRED_SEC && z.fxT <= 0) {
          z.fxT = 0.045;
          this.particles.emit("ash_flakes", z.x + (Math.random() - 0.5) * 44 * sc, fy - Math.random() * 80 * sc, 0.3);
        }
        if (z.stateT <= 0) this.killZombie(z);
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
      const ZT = TIMINGS.zombie;
      const slowFactor = z.slow > 0 ? ZT.slowFactor : 1;
      z.animT += dt * slowFactor;
      if (z.state === "tangled") {
        z.stateT -= dt;
        z.fxT -= dt;
        if (z.fxT <= 0) {
          z.fxT = 0.24;
          this.particles.emit("water_splash", z.x + (Math.random() - 0.5) * 30, fy - 14, 0.3);
        }
        if (z.stateT <= 0) {
          if (z.tangledKelp) {
            // Водоросль утащила под воду: без отлёта головы/руки, только брызги
            this.particles.emit("water_splash", z.x, fy - 16, 1.2);
            this.burst(z.x, fy - 10, "#B3E5FC", 12, 120);
            this.killZombie(z);
            continue;
          }
          z.state = "walk";
        }
        continue;
      }
      if (z.inWater) {
        z.fxT -= dt;
        if (z.fxT <= 0) {
          z.fxT = 0.3;
          this.particles.emit("water_splash", z.x - 16 * sc, rowFootY(this.geom, z.r) - 12, 0.22);
        }
      }
      if (z.hypno) {
        // Гипноз (ТЗ §14): развернулся к дому, останавливается и грызёт встречных зомби
        let prey: ZombieInstance | null = null;
        for (const other of this.zombies) {
          if (other === z || !this.isZombieAlive(other) || other.hypno || other.r !== z.r) continue;
          if (other.x > z.x && other.x - z.x < 58 && (!prey || other.x < prey.x)) prey = other;
        }
        if (prey) {
          z.state = "eat";
          z.eatR = z.r;
          const prevPhase = z.eatPhase;
          z.eatPhase = (z.eatPhase + dt / EAT_CYCLE_SEC) % 1;
          if (crossedEatContact(prevPhase, z.eatPhase)) {
            z.eatAlt = !z.eatAlt;
            sound.chomp(z.eatAlt);
            this.burst(prey.x - 14, fy - 52, "#E040FB", 3, 80);
            this.particles.emit("plant_bite", prey.x - 10, fy - 52, 1);
          }
          this.damageZombie(prey, z.def.eatDps * dt, false, true);
        } else {
          if (z.state === "eat") z.state = "walk";
          z.x += 34 * dt;
          z.walkPhase = (z.walkPhase ?? z.phase) + dt * ((2 * Math.PI) / ZT.walkCycleSec);
        }
        if (z.x > CANVAS_W + 100) this.killZombie(z);
        continue;
      }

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
          z.stateDur = TIMINGS.cola.dashSec;
          sound.cola();
          // Шипящая пена и брызги вместо текста над зомби
          this.particles.emit("snow_shatter", z.x - 30 * sc, fy - 86 * sc, 0.8);
          this.burst(z.x - 28 * sc, fy - 84 * sc, "#FFFFFF", 10, 130);
        }
      }
      if (z.state === "dash") {
        z.stateT -= dt;
        z.x -= 360 * dt;
        z.fxT -= dt;
        if (z.fxT <= 0) {
          z.fxT = 0.05;
          this.burst(z.x + 28 * sc, fy - 58 * sc, "#FFFFFF", 2, 70);
        }
        if (z.stateT <= 0) z.state = "walk";
        continue;
      }
      if (z.def.id === "boss_juice") {
        z.healT -= dt;
        if (z.state === "heal") {
          z.stateT -= dt;
          z.fxT -= dt;
          if (z.fxT <= 0) {
            z.fxT = 0.14;
            const dropCol = Math.random() < 0.5 ? "#FFB300" : "#81C784";
            this.burst(z.x - 16 * sc, fy - 82 * sc, dropCol, 1, 40);
          }
          if (z.stateT <= 0) {
            z.state = "walk";
            z.hp = Math.min(z.maxHp, z.hp + z.maxHp * TIMINGS.juice.healRatio);
            // Лечение — зелёные искры вокруг зомби вместо текста
            this.particles.emit("spark_burst", z.x, fy - 66 * sc, 0.9);
            this.burst(z.x, fy - 70 * sc, "#81C784", 8, 90);
          }
          continue;
        }
        if (z.healT <= 0 && z.hp < z.maxHp) {
          z.state = "heal";
          z.stateT = TIMINGS.juice.healSec;
          z.stateDur = TIMINGS.juice.healSec;
          z.healT = TIMINGS.juice.cycleSec;
          z.fxT = 0;
          sound.juice();
          continue;
        }
      }
      if (z.def.id === "boss_headshake") {
        z.shakeT -= dt;
        if (z.state === "shake") {
          z.stateT -= dt;
          z.fxT -= dt;
          if (z.fxT <= 0) {
            z.fxT = 0.09;
            this.particles.emit("steam", z.x + (Math.random() - 0.5) * 34 * sc, fy - 100 * sc, 0.5);
          }
          if (z.stateT <= 0) z.state = "walk";
        } else if (z.shakeT <= 0) {
          z.state = "shake";
          z.stateT = TIMINGS.headshake.shakeSec;
          z.stateDur = TIMINGS.headshake.shakeSec;
          z.shakeT = TIMINGS.headshake.cycleSec;
          z.fxT = 0;
          z.slow = 0;
          sound.headshake();
          for (const p of this.plants) {
            if (p.r === z.r && Math.abs(cellCenterX(this.geom, p.c) - z.x) < this.geom.cellW * 1.6) {
              p.stun = TIMINGS.headshake.stunSec;
            }
          }
        }
      }
      if (z.def.id === "boss_mega_gargantuar" && !z.impThrown && z.hp > 0 && z.hp <= z.maxHp * TIMINGS.gargantuar.impThrowHpRatio) {
        // На 50 % HP — пауза 0.65 с и бросок мини-импа по параболе
        z.impThrown = true;
        z.state = "imp_throw";
        z.stateT = TIMINGS.gargantuar.impPauseSec;
        z.stateDur = TIMINGS.gargantuar.impPauseSec;
        sound.bark();
      }
      if (z.state === "imp_throw") {
        z.stateT -= dt;
        if (z.stateT <= 0) {
          this.throwImp(z);
          z.state = "walk";
        }
        continue;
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

      const lurchAvg = ZT.lurchMin + ZT.lurchAmp * (2 / Math.PI);
      const spd = zombieSpeedPxPerSec(z.def.speed, this.geom.cellW, z.secPerCell) * slowFactor;
      const col = this.colAt(z.x);
      const cell = col >= 0 && col < GRID_COLS && z.r >= 0 && z.r < this.geom.rows ? this.grid[z.r][col] : null;

      if (z.state === "smash") {
        z.stateT -= dt;
        if (z.stateT <= 0) {
          this.applySmashHit(z, fy, sc);
          z.state = "walk";
          z.smashCd = 0.35;
        }
        continue;
      }

      if (z.state === "eat" && cell) {
        if (!this.cellHasFood(cell)) {
          z.state = "walk";
          z.eatC = -1;
          z.eatPhase = 0;
          continue;
        }
        const eatMul = slowFactor;
        const prevPhase = z.eatPhase;
        z.eatPhase = (z.eatPhase + (dt / EAT_CYCLE_SEC) * eatMul) % 1;
        const bx = cellCenterX(this.geom, col);
        if (crossedEatContact(prevPhase, z.eatPhase)) {
          // Кадр контакта укуса: звук, отдача растения, 3–4 частицы крошек/листьев
          z.eatAlt = !z.eatAlt;
          sound.chomp(z.eatAlt);
          if (cell.plant) {
            cell.plant.recoil = ZT.biteRecoil;
            if (cell.plant.def.kind === "garlic") cell.plant.grimaceT = PLANT_ANIM.garlicGrimaceSec;
          }
          const crumbCol = cell.armor > 0 ? "#FF9800" : "#81C784";
          const by = fy - 42 * sc;
          this.burst(bx + 10, by, crumbCol, z.eatAlt ? 4 : 3, 85);
          this.particles.emit(cell.armor > 0 ? "stone_crumbs" : "leaf_scatter", bx + 10, by, 0.25);
        }
        if (cell.plant && cell.plant.def.kind === "garlic" && cell.armor <= 0) {
          z.stateT += dt;
          cell.plant.hp -= 40 * eatMul * dt;
          if (z.stateT > 1.4) {
            z.stateT = 0;
            z.state = "walk";
            z.eatPhase = 0;
            const dir = Math.random() < 0.5 ? 1 : -1;
            const canStand = (rr: number) =>
              rr >= 0 &&
              rr < this.geom.rows &&
              this.enabledRows.includes(rr) &&
              !(this.loc === "pool" && [2, 3].includes(rr) && !z.def.water);
            const nr = canStand(z.r + dir) ? z.r + dir : canStand(z.r - dir) ? z.r - dir : z.r;
            if (nr !== z.r) {
              z.r = nr;
              this.particles.emit("leaf_scatter", z.x, rowFootY(this.geom, z.r) - 50, 0.8);
              this.particles.emit("spores", z.x, rowFootY(this.geom, z.r) - 40, 0.6);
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
              z.eatPhase = 0;
              // Гипноз — фиолетовая тонировка (кэш спрайтов) + вспышка искр, без текста
              this.particles.emit("spark_burst", z.x, fy - 60 * sc, 1.1);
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

      z.smashCd = Math.max(0, z.smashCd - dt);
      const cycleSec = z.def.id === "boss_mega_gargantuar" || z.def.id === "boss_super_snowmobile" ? ZT.gargantuarWalkCycleSec : ZT.walkCycleSec;
      z.walkPhase = (z.walkPhase ?? z.phase) + dt * ((2 * Math.PI) / cycleSec) * slowFactor;
      const lurch = z.sled || z.def.id === "boss_super_snowmobile" ? 1 : ZT.lurchMin + ZT.lurchAmp * Math.abs(Math.sin(z.walkPhase));
      const lurchNorm = z.sled || z.def.id === "boss_super_snowmobile" ? 1 : lurchAvg;
      z.x -= (spd * lurch) / lurchNorm * dt;
      if ((z.def.id === "boss_snow_sled" && z.sled) || z.def.id === "boss_super_snowmobile") this.addIceTrail(z.r, z.x);

      // Шаговый звук, пыль из-под ног и микро-тряска гиганта (два шага на цикл)
      const stepSin = Math.sin(z.walkPhase);
      if (!z.inWater && !z.sled && z.def.id !== "boss_super_snowmobile" && z.prevWalkSin !== 0 && stepSin * z.prevWalkSin < 0 && z.state === "walk") {
        const heavy = !!z.def.smash;
        this.burst(z.x - 8 * sc, rowFootY(this.geom, z.r) - 2, "#E6DDD2", heavy ? 4 : 2, heavy ? 60 : 42);
        if (heavy || Math.random() < 0.4) sound.zombieStep(heavy);
        if (z.def.id === "boss_mega_gargantuar") this.screenShake = Math.max(this.screenShake, 0.9);
      }
      z.prevWalkSin = stepSin;

      if (z.def.smash && z.smashCd <= 0 && z.state === "walk" && cell && col >= 0 && cell.plant && z.x <= cellCenterX(this.geom, col) + this.geom.cellW * 0.62) {
        // Замах 0.45 с → удар со встряской экрана 8 (в applySmashHit)
        z.state = "smash";
        z.stateT = TIMINGS.gargantuar.smashSec;
        z.stateDur = TIMINGS.gargantuar.smashSec;
        z.eatC = -1;
        continue;
      }
      if (cell && col >= 0 && col < GRID_COLS && this.cellHasFood(cell) && z.x <= cellCenterX(this.geom, col) + this.geom.cellW * 0.25) {
        z.state = "eat";
        z.eatR = z.r;
        z.eatC = col;
        z.stateT = 0;
        z.eatPhase = 0;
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
      pr.rot = (pr.rot ?? 0) + (pr.vrot ?? 0) * dt;
      if (pr.kind === "lob") {
        // Честная парабола (ballistics.solveLob/lobSample): гравитация, дуга и упреждение
        pr.t += dt;
        const smp = lobSample(
          {
            sx: pr.sx,
            sy: pr.sy,
            tx: pr.tx,
            ty: pr.ty,
            arcH: pr.arcH ?? 0,
            tFlight: pr.dur,
            vx: pr.vx,
            vy0: pr.vy,
            g: pr.grav ?? 0,
          },
          pr.t
        );
        pr.x = smp.x;
        pr.y = smp.y;
        if (pr.t >= pr.dur) {
          pr.dead = true;
          this.lobImpact(pr);
        }
        continue;
      }
      if (pr.kind === "imp") {
        // Мини-имп летит по параболе (g = 1100, 0.72 с); Зонтик-тян 3×3 отражает и импов
        pr.t += dt;
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.vy += (pr.grav ?? TIMINGS.gargantuar.impGravity) * dt;
        const icol = this.colAt(pr.x);
        if (!pr.reflected && icol >= 0 && icol < GRID_COLS) {
          const ushield = this.plants.find(
            (pl) => pl.id === "umbrella_leaf" && pl.hp > 0 && Math.abs(pl.r - pr.r) <= 1 && Math.abs(pl.c - icol) <= 1
          );
          if (ushield) {
            pr.reflected = true;
            pr.vx = 150 + Math.random() * 50;
            pr.vy = -330;
            ushield.bounceT = PLANT_ANIM.umbrellaBounceSec;
            this.particles.emit("snow_shatter", pr.x, pr.y, 0.6);
            this.burst(pr.x, pr.y, "#E1F5FE", 8);
            sound.snow();
          }
        }
        if (!pr.reflected && pr.vy > 0 && pr.y >= pr.ty) {
          pr.dead = true;
          pr.y = pr.ty;
          this.particles.emit("snow_shatter", pr.x, pr.ty - 6, 1.0);
          this.burst(pr.x, pr.ty - 8, "#FFFFFF", 12, 120);
          const imp = this.spawnZombie("boss_mini_imp", pr.r);
          imp.x = Math.max(this.geom.gridX + 10, Math.min(CANVAS_W - 20, pr.x));
          imp.walkPhase = Math.random() * 6;
          sound.limbDrop();
          continue;
        }
        if (pr.reflected && (pr.x > CANVAS_W + 60 || (pr.vy > 0 && pr.y >= pr.ty + 10))) {
          pr.dead = true;
          this.particles.emit("snow_shatter", pr.x, Math.min(pr.y, pr.ty), 0.5);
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
        pr.rot = velocityAngle(dx, dy);
        if (dist < 26) {
          this.damageZombie(tgt, pr.dmg, false, false);
          pr.dead = true;
          this.particles.emit("star_spark", tx, ty, 0.6);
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
            this.particles.emit("star_spark", pr.x, pr.y, 1);
            break;
          }
        }
        if (pr.t > pr.dur) pr.dead = true;
        continue;
      }

      pr.t += dt;
      pr.x += pr.vx * dt;
      if (pr.kind === "snowball") {
        const col = this.colAt(pr.x);
        if (col >= 0 && col < GRID_COLS) {
          // Зонтик-лист: отражение снежков/валунов 3×3 (ТЗ §14) с пружинящим подскоком
          const shield = this.plants.find(
            (pl) => pl.id === "umbrella_leaf" && pl.hp > 0 && Math.abs(pl.r - pr.r) <= 1 && Math.abs(pl.c - col) <= 1
          );
          if (shield) {
            shield.bounceT = PLANT_ANIM.umbrellaBounceSec;
            if (!pr.reflected) {
              // Валун отражается обратно (может задеть самого снегоход-босса)
              pr.reflected = true;
              pr.vx = Math.abs(pr.vx) * 1.15;
              this.particles.emit("snow_shatter", pr.x, pr.y, 0.5);
              this.burst(pr.x, pr.y, "#E1F5FE", 6);
              sound.snow();
              continue;
            }
            pr.dead = true;
            this.particles.emit("snow_shatter", pr.x, pr.y, 0.6);
            this.burst(pr.x, pr.y, "#E1F5FE", 8);
            continue;
          }
          if (pr.reflected) {
            // Отражённый валун бьёт встречного зомби
            const victim = this.zombies.find(
              (z) => this.isZombieAlive(z) && !z.hypno && z.r === pr.r && Math.abs(z.x - pr.x) < 44
            );
            if (victim) {
              this.damageZombie(victim, 600, true, false);
              this.particles.emit("snow_shatter", pr.x, pr.y, 0.8);
              pr.dead = true;
              continue;
            }
            continue;
          }
          const cell = this.grid[pr.r][col];
          if (cell.plant) {
            cell.plant.hp -= pr.dmg;
            pr.dead = true;
          }
        } else if (pr.reflected) {
          continue;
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

      // Орех-шар в боулинге: отскок от правого края в соседний разрешённый ряд (±1), затем обратно
      if (pr.bounces && pr.bounces > 0 && pr.vx > 0 && pr.x >= this.geom.gridX + this.geom.gridW - 6) {
        pr.bounces--;
        let nr = pr.r + 1;
        if (nr >= this.geom.rows || !this.enabledRows.includes(nr)) nr = pr.r - 1;
        if (nr >= 0 && nr < this.geom.rows && this.enabledRows.includes(nr)) {
          pr.r = nr;
          pr.y = rowFootY(this.geom, nr) - 36;
          pr.vx = -Math.abs(pr.vx);
          this.particles.emit("spark_burst", pr.x, pr.y, 0.5);
        }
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

      // Факел-пень (ТЗ §14.1): горошина → огненный горох (×2 урон, 35 % сплэш), снежная → обычная
      if ((pr.kind === "pea" || pr.kind === "snow") && !pr.torched) {
        const col = this.colAt(pr.x);
        if (col >= 0 && col < GRID_COLS) {
          const pl = this.grid[pr.r][col].plant;
          if (pl && pl.id === "torchwood") {
            const conv = torchwoodConvert(pr.kind, pr.dmg);
            pr.torched = true;
            if (conv.changed) {
              pr.kind = conv.kind;
              pr.dmg = conv.dmg;
              if (conv.kind === "fire") {
                pr.pierce = false;
                pr.splash = FIRE_SPLASH_RATIO;
              }
              this.particles.emit("fire_embers", pr.x, pr.y, 0.5);
            }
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
        this.hitZombieWithProjectile(pr, hit);
        if (!pr.pierce) pr.dead = true;
      }
    }
    this.projs = this.projs.filter((p) => !p.dead);
  }

  /** Попадание прямого снаряда: частицы, замедление снежка, сплэш огненного гороха 35 % по 3×3. */
  private hitZombieWithProjectile(pr: Projectile, hit: ZombieInstance): void {
    if (pr.kind === "fire") {
      hit.slow = 0;
      this.damageZombie(hit, pr.dmg, false, false);
      const ratio = pr.splash ?? FIRE_SPLASH_RATIO;
      const impactCol = this.colAt(hit.x);
      for (const z of [...this.zombies]) {
        if (z === hit || !this.isZombieAlive(z) || z.hypno) continue;
        if (splashHits(hit.r, impactCol, z.r, this.colAt(z.x))) {
          z.slow = 0;
          this.damageZombie(z, splashDamage(pr.dmg, ratio), false, true);
        }
      }
      this.particles.emit("fire_embers", pr.x, pr.y, 1);
      this.burst(pr.x, pr.y, "#FFB74D", 6, 100);
      return;
    }
    if (pr.kind === "snow") {
      this.damageZombie(hit, pr.dmg, false, false, true);
      this.particles.emit("snow_shatter", pr.x, pr.y, 0.8);
      this.burst(pr.x, pr.y, "#B3E5FC", 6, 100);
      sound.snow();
      return;
    }
    this.damageZombie(hit, pr.dmg, false, false);
    this.particles.emit("pea_splat", pr.x, pr.y, 1);
    this.burst(pr.x, pr.y, "#8BC34A", 6, 100);
    sound.peaHit();
  }

  /** Попадание навесного снаряда: прямое попадание, сплэш арбуза/ледяного арбуза 3×3 (50 %), масло. */
  private lobImpact(pr: Projectile): void {
    const impactCol = this.colAt(pr.tx);
    const isMelon = !!pr.aoe;
    const isCold = (pr.slow ?? 0) > 0;
    const slowSec = pr.slow || TIMINGS.zombie.slowSec;

    const direct: ZombieInstance[] = [];
    if (pr.target && this.isZombieAlive(pr.target) && this.zombies.includes(pr.target)) {
      direct.push(pr.target);
    } else {
      const near = this.zombies.find(
        (z) => this.isZombieAlive(z) && !z.hypno && z.r === pr.r && Math.abs(z.x - pr.tx) < this.geom.cellW * 0.5
      );
      if (near) direct.push(near);
    }
    for (const z of direct) {
      this.damageZombie(z, pr.dmg, true, true, isCold, 0, false, slowSec);
      if (pr.butter) {
        z.butter = Math.max(z.butter, pr.butter);
        this.particles.emit("butter_crumbs", z.x, rowFootY(this.geom, z.r) - 92, 1);
        sound.butter();
      }
    }
    if (isMelon) {
      const splash = splashDamage(pr.dmg, MELON_SPLASH_RATIO);
      for (const z of [...this.zombies]) {
        if (direct.includes(z) || !this.isZombieAlive(z) || z.hypno) continue;
        if (splashHits(pr.r, impactCol, z.r, this.colAt(z.x))) {
          this.damageZombie(z, splash, true, true, isCold, 0, false, slowSec);
        }
      }
      this.particles.emit(isCold ? "snow_shatter" : "melon_chunks", pr.tx, pr.ty, isCold ? 1.4 : 1);
      this.burst(pr.tx, pr.ty, isCold ? "#B3E5FC" : "#66BB6A", 18, 210);
      sound.melonSplat();
    } else if (direct.length > 0) {
      this.particles.emit(pr.butter ? "butter_crumbs" : "ballistic_splash", pr.tx, pr.ty, 1);
      this.burst(pr.tx, pr.ty, isCold ? "#B3E5FC" : "#AED581", 8);
      if (!pr.butter) sound.peaHit();
    } else {
      this.particles.emit("ballistic_splash", pr.tx, pr.ty, 0.6);
    }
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

  /** Кэш мягких радиальных спрайтов свечения: один canvas на цвет, никаких градиентов в кадре. */
  private glowSprite(rgb: string): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    if (!this.glowSprites) this.glowSprites = new Map();
    const cached = this.glowSprites.get(rgb);
    if (cached) return cached;
    const size = 128;
    const cv = document.createElement("canvas");
    cv.width = size;
    cv.height = size;
    const g = cv.getContext("2d");
    if (!g) return null;
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, `rgba(${rgb},1)`);
    grad.addColorStop(0.4, `rgba(${rgb},0.45)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    this.glowSprites.set(rgb, cv);
    return cv;
  }

  /** Мягкое аддитивное или обычное свечение из кэша: дёшево для мобильного FPS. */
  private drawGlow(
    ctx: CanvasRenderingContext2D,
    rgb: string,
    x: number,
    y: number,
    rx: number,
    ry: number,
    alpha: number,
    comp: GlobalCompositeOperation = "lighter"
  ): void {
    const sp = this.glowSprite(rgb);
    if (!sp || alpha <= 0) return;
    const prevA = ctx.globalAlpha;
    const prevOp = ctx.globalCompositeOperation;
    ctx.globalAlpha = prevA * alpha;
    if (comp === "lighter") {
      ctx.globalCompositeOperation = "lighter";
    } else {
      ctx.globalCompositeOperation = comp;
    }
    ctx.drawImage(sp, x - rx, y - ry, rx * 2, ry * 2);
    ctx.globalAlpha = prevA;
    ctx.globalCompositeOperation = prevOp;
  }

  /** Золотая монетка (Календула, редкий дроп с зомби): вращается вокруг вертикальной оси. */
  private drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, spin = 0): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.5 + 0.5 * Math.abs(Math.cos(spin)), 1);
    const g = ctx.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, "#FFF9C4");
    g.addColorStop(0.45, "#FFD54F");
    g.addColorStop(1, "#D89B12");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.strokeStyle = "#8D6E00";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.strokeStyle = "rgba(141, 110, 0, 0.6)";
    ctx.stroke();
    ctx.fillStyle = "#8D6E00";
    ctx.font = `900 ${Math.max(8, Math.round(r * 1.15))}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★", 0, r * 0.06);
    ctx.restore();
  }

  /** Мягкие расходящиеся круги на воде бассейна (ряды 2–3), без градиентов и аллокаций. */
  private drawPoolRings(ctx: CanvasRenderingContext2D): void {
    const waterRows = LOCATIONS[this.loc].waterRows;
    if (waterRows.length === 0) return;
    const prevA = ctx.globalAlpha;
    const prevOp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = "rgba(223, 246, 255, 0.9)";
    for (const r of waterRows) {
      const y = this.geom.gridY + (r + 0.55) * this.geom.cellH;
      for (let i = 0; i < 6; i++) {
        const seed = r * 31 + i * 17;
        const period = 3.2 + ((seed * 7919) % 10) * 0.14;
        const k = ((this.time + (seed % 7) * 0.53) % period) / period;
        const cx = this.geom.gridX + ((((seed * 137) % 97) + 0.5) / 97) * this.geom.gridW;
        const rx = 10 + k * 48;
        ctx.globalAlpha = prevA * (1 - k) * 0.38;
        ctx.lineWidth = 2.2 - k * 1.4;
        ctx.beginPath();
        ctx.ellipse(cx, y, rx, rx * 0.26, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = prevA;
    ctx.globalCompositeOperation = prevOp;
  }

  private drawAmbientLighting(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    if (this.loc === "night") {
      // Ночная вуаль-виньетка: мягкое лунное пятно над полем, тёмные края
      const nightWash = ctx.createRadialGradient(CANVAS_W * 0.52, CANVAS_H * 0.45, 260, CANVAS_W * 0.52, CANVAS_H * 0.45, 920);
      nightWash.addColorStop(0, "rgba(18, 36, 86, 0.04)");
      nightWash.addColorStop(1, "rgba(6, 12, 34, 0.28)");
      ctx.fillStyle = nightWash;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Тёплое свечение окон дома (слева) и мерцание ёлки с гирляндой (справа)
      const pulse = 0.88 + 0.12 * Math.sin(this.time * 2.4);
      this.drawGlow(ctx, "255,196,88", 180, 215, 160, 160, 0.18 * pulse);
      this.drawGlow(ctx, "255,184,72", 148, 520, 130, 130, 0.14 * pulse);
      this.drawGlow(ctx, "255,210,110", 1510, 680, 180, 180, 0.16 * (0.85 + 0.15 * Math.sin(this.time * 3.5)));
      this.drawGlow(ctx, "110,230,255", 1525, 580, 110, 110, 0.12 * (0.8 + 0.2 * Math.cos(this.time * 4.1)));
    } else if (this.loc === "pool") {
      // Мягкие солнечные каустики на воде рядов 2–3 (кэшированный спрайт) + круги на воде
      const poolTop = this.geom.gridY + 2 * this.geom.cellH + 8;
      const poolBot = this.geom.gridY + 4 * this.geom.cellH - 8;
      for (let i = 0; i < 10; i++) {
        const cx = this.geom.gridX + ((i * 118 + this.time * 18) % (this.geom.gridW - 60)) + 30;
        const cy = poolTop + 18 + ((i * 53) % Math.max(20, poolBot - poolTop - 36));
        const a = 0.1 + 0.08 * Math.sin(this.time * 3 + i * 1.4);
        this.drawGlow(ctx, "210,250,255", cx, cy, 58, 20, a);
      }
      this.drawPoolRings(ctx);
    }

    // Тёплое динамическое освещение растений: torchwood, jalapeno, подсолнухи/солнцегриб, Календула, Фонарь
    for (const p of this.plants) {
      if (p.hp <= 0) continue;
      const cell = this.grid[p.r][p.c];
      const lift = (cell.lily ? LILY_PLANT_LIFT_Y : 0) + (cell.pot ? POT_PLANT_LIFT_Y : 0);
      const px = cellCenterX(this.geom, p.c);
      const fy = rowFootY(this.geom, p.r) + lift + roofSlopeOffsetY(this.loc, px, this.geom, p.r);
      if (p.id === "torchwood" || p.id === "jalapeno") {
        const rad = 115 + Math.sin(this.time * 9 + p.phase) * 10;
        this.drawGlow(ctx, "255,138,36", px, fy - 48, rad, rad, 0.3);
      } else if (p.id === "sunflower" || p.id === "twin_sunflower" || p.id === "sun_shroom" || p.id === "marigold") {
        const g0 = clamp01(p.glow);
        const night = this.loc === "night";
        const rad = (night ? 100 : 58) + 42 * g0;
        const base = night ? 0.2 : 0.09;
        this.drawGlow(ctx, "255,224,102", px, fy - 44, rad, rad, base + 0.34 * g0);
      } else if (p.id === "plantern") {
        const night = this.loc === "night";
        const rad = (night ? 170 : 120) + Math.sin(this.time * 3.1 + p.phase) * 6;
        this.drawGlow(ctx, "255,228,150", px, fy - 56, rad, rad, night ? 0.34 : 0.2);
      }
    }
    // Мягкое золотое свечение солнц и монет (этап 4.4)
    for (const s of this.suns) {
      const sc = s.scale ?? 1;
      const rad = 64 * sc;
      this.drawGlow(ctx, s.isCoin ? "255,213,79" : "255,224,102", s.x, s.y, rad, rad, 0.42);
    }
    for (const pr of this.projs) {
      if (pr.kind === "fire") this.drawGlow(ctx, "255,145,42", pr.x, pr.y, 44, 44, 0.36);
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
      // Ледяной след саней (ТЗ §14): тает со временем и от Перца
      this.drawIceTrail(ctx, r);
      // Static ground items (lily pads, pots, graves)
      for (let c = 0; c < GRID_COLS; c++) {
        const cell = this.grid[r][c];
        const px = cellCenterX(this.geom, c);
        const fy = rowFootY(this.geom, r) + roofSlopeOffsetY(this.loc, px, this.geom, r);
        if (cell.pot) {
          this.drawContactShadow(ctx, px, fy + 3, 38, 12);
          this.assets.drawUnitAnchored(ctx, "pot_icon", px, fy + 8, 118, 112);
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
          const lift = (cell.lily ? LILY_PLANT_LIFT_Y : 0) + (cell.pot ? POT_PLANT_LIFT_Y : 0);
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
          const lift = (cell.lily ? LILY_PLANT_LIFT_Y : 0) + (cell.pot ? POT_PLANT_LIFT_Y : 0);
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
      const st = s.state ?? "idle";
      const sc = s.scale ?? 1;
      const alpha = st === "idle" ? sunLifeAlpha(s.life, this.time) : 1;
      if (st !== "collect") this.drawContactShadow(ctx, s.x, s.ty + 22, 24 * sc, 8 * sc);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (s.isCoin) this.drawCoin(ctx, s.x, s.y, 23 * sc, this.time * 4 + s.ty * 0.02);
      else this.assets.drawCentered(ctx, "sun", s.x, s.y, 76 * sc, 76 * sc);
      ctx.restore();
    }
    // Волна огня Перца, ударные кольца взрывов, металл Магнита, Кофе-боб (этап 4)
    this.drawFireWaves(ctx);
    this.drawShockwaves(ctx);
    this.drawMagnetFlies(ctx);
    this.drawCoffeeFx(ctx);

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
    this.particles.draw(ctx);

    this.drawAmbientLighting(ctx);
    this.drawFrost(ctx);

    if (this.level.fog && this.fogClearT <= 0) this.drawFog(ctx);
    this.drawSnow(ctx);
    if (this.level.fog) {
      for (const p of this.plants) {
        if (p.id === "plantern") {
          const px = cellCenterX(this.geom, p.c);
          const py = rowFootY(this.geom, p.r) + roofSlopeOffsetY(this.loc, px, this.geom, p.r) - 40;
          this.drawGlow(ctx, "255,240,180", px, py, this.geom.cellW * 2.5, this.geom.cellW * 2.5, 0.52);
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

    if (this.paused && this.state === "play") this.drawPauseOverlay(ctx);
    if (this.state !== "play") this.drawEnd(ctx);
  }

  /** Оверлей паузы (Space / кнопка): подсказки по горячим клавишам. */
  private drawPauseOverlay(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = "rgba(8, 12, 28, 0.58)";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    this.drawOutlinedText(ctx, "ПАУЗА", CANVAS_W / 2, 400, "#FFE082", '900 72px Georgia, "Times New Roman", serif', "#1B1726", 10);
    this.drawOutlinedText(ctx, "Space — продолжить · Esc — снять выбор · 1–9 — карточка · S — лопата", CANVAS_W / 2, 468, "#E1F5FE", this.hudFont(22), "#1b1220", 5);
    ctx.restore();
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

  /** Есть ли у растения цель для наведения (замах — только при наличии цели, ТЗ §13.2). */
  private plantHasTarget(p: PlantInstance): boolean {
    if (p.stun > 0) return false;
    const px = cellCenterX(this.geom, p.c);
    if (p.def.kind === "fume") {
      if (p.id === "gloom_shroom") {
        return this.zombies.some((z) => this.isZombieAlive(z) && !z.hypno && Math.abs(z.r - p.r) <= 1 && Math.abs(z.x - px) <= this.geom.cellW * 1.5);
      }
      const range = p.id === "puff_shroom" ? 3 : 4;
      return this.zombies.some((z) => this.isZombieAlive(z) && !z.hypno && z.r === p.r && z.x > px - 20 && z.x <= px + range * this.geom.cellW);
    }
    if (p.def.kind === "shooter" || p.def.kind === "upgrade" || p.def.kind === "lobbed") return this.validTarget(p) !== null;
    return false;
  }

  /** Поза растения по состоянию — единая система анимаций plantAnim.computePlantPose (этап 4). */
  private plantPose(p: PlantInstance, sleeping: boolean, chewing: boolean): PlantPose {
    const fuseDur = p.id === "jalapeno" ? TIMINGS.plants.jalapenoFuseSec : TIMINGS.plants.instantFuseSec;
    const fuse = p.def.kind === "instant" && p.armed && p.id !== "hypno_shroom" ? clamp01(1 - Math.max(0, p.t) / fuseDur) : 0;
    return computePlantPose({
      id: p.id,
      kind: p.def.kind,
      phase: p.phase,
      age: p.age,
      time: this.time,
      t: p.t,
      state: p.state,
      stateT: p.state === "throw" ? p.throwT : p.stateT,
      recoil: p.recoil,
      muzzle: p.muzzle,
      hasTarget: this.plantHasTarget(p),
      hidden: !!p.hidden,
      scare: p.scare,
      sleeping,
      chewing,
      chewFrac: 0,
      glow: p.glow,
      fuse,
      armed: !!p.armed,
      mineProgress: p.state === "arming" ? clamp01(1 - p.t / TIMINGS.plants.potatoMineArmSec) : 0,
      popT: p.popT,
      landT: p.landT,
      gulpT: p.gulpT,
      bounceT: p.bounceT,
      lungeT: p.lungeT,
      spinT: p.spinT,
      grimaceT: p.grimaceT,
      graveT: p.graveT,
    });
  }

  private drawAnimatedPlant(ctx: CanvasRenderingContext2D, p: PlantInstance): void {
    const px = cellCenterX(this.geom, p.c);
    const cell = this.grid[p.r][p.c];
    const lift = (cell.lily ? LILY_PLANT_LIFT_Y : 0) + (cell.pot ? POT_PLANT_LIFT_Y : 0) + roofSlopeOffsetY(this.loc, px, this.geom, p.r);
    const fy = rowFootY(this.geom, p.r) + lift;
    const sleeping = isSleeping(p.def, this.loc) && p.state !== "awake";
    const chewing = p.def.kind === "chomper" && p.chew > 0;
    const size = Math.min(this.geom.cellW, this.geom.cellH) + 18;
    const footX = px + plantFootOffsetPx(p.id, size);

    // Контактная тень сжимается, пока Кабачок в прыжке (тень остаётся на земле)
    const jumpLift =
      p.def.kind === "squash" && p.state === "jump"
        ? Math.sin(clamp01(1 - p.stateT / TIMINGS.zombie.squashJumpSec) * Math.PI) * 115
        : 0;
    const shadowK = 1 - Math.min(0.55, jumpLift / 210);
    this.drawContactShadow(ctx, px, fy, (cell.pot ? 24 : 36) * shadowK, (cell.pot ? 8 : 12) * shadowK);

    if (p.hidden) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      this.assets.drawUnitAnchored(ctx, p.id, footX, fy + 10, size * 0.72, size * 0.56);
      ctx.restore();
      return;
    }

    const pose = this.plantPose(p, sleeping, chewing);
    const armSprite = PULT_ARM_BY_ID[p.id];

    // Катапульты: тело + отдельный рычаг *_arm.png с готовым снарядом в ложке (ТЗ §13.2)
    if (armSprite && this.assets.get(armSprite)) {
      const payload = p.id === "kernel_pult" && p.nextButter ? "butter" : PULT_PAYLOAD_BY_ID[p.id];
      ctx.save();
      ctx.translate(footX + pose.x, fy + pose.y);
      ctx.rotate(pose.rot);
      ctx.scale(pose.sx, pose.sy);
      ctx.globalAlpha *= pose.alpha;
      this.rig.drawCatapultPlant(
        ctx,
        p.id,
        armSprite,
        { phase: pose.armPhase, progress: pose.armProgress, payloadSprite: pose.showPayload ? payload : "" },
        0,
        0,
        size,
        this.time,
        p.phase
      );
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(footX + pose.x, fy + pose.y);
    ctx.rotate(pose.rot);
    ctx.scale(pose.sx, pose.sy);
    ctx.globalAlpha *= pose.alpha;
    if (sleeping) ctx.globalAlpha *= 0.58;
    let spriteId = p.id;
    if (p.id === "wall_nut" || p.id === "tall_nut") {
      const stage = armorStage(p.hp, p.maxHp);
      if (stage && this.assets.get(`${p.id}${stage}`)) spriteId = `${p.id}${stage}`;
    } else if (p.id === "meme_dog") {
      if (chewing) spriteId = "meme_dog_chew";
      else if ((p.biteT ?? 0) > 0 && this.assets.get("meme_dog_bite")) spriteId = "meme_dog_bite";
    } else if (p.id === "sun_shroom" && p.grown) {
      ctx.scale(1.14, 1.14);
    }
    this.assets.drawUnitAnchored(ctx, spriteId, 0, 0, size, size);
    ctx.restore();

    // Золотое предсвечение подсолнуха/солнцегриба/календулы перед рождением солнца (0..1)
    if (isSunMaker(p.id) && pose.glow > 0.01) {
      this.drawGlow(ctx, "255,224,102", footX, fy - 48, 78, 78, 0.42 * pose.glow);
    }
    // Вспышка дула стрелка (0.06 с)
    if (!armSprite && pose.muzzle > 0.02) {
      const mx = footX + size * 0.34;
      const my = fy - size * 0.52;
      this.drawGlow(ctx, "255,235,130", mx, my, 18, 18, pose.muzzle * 0.9);
    }
    // Красный мигающий маячок взведённой (или взводящейся) Картофельной мины
    if (p.id === "potato_mine" && pose.beacon > 0.5) {
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(this.time * 18 + p.phase);
      ctx.fillStyle = "#FF5252";
      ctx.beginPath();
      ctx.arc(px, fy - size * 0.72 + pose.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (chewing) {
      const chewMax = p.def.chewSec ?? TIMINGS.plants.chomperChewSec;
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(px - 32, fy - size + 6, 64, 7);
      ctx.fillStyle = "#FFD54F";
      ctx.fillRect(px - 31, fy - size + 7, 62 * Math.max(0, 1 - p.chew / chewMax), 5);
    }
  }

  /** Сгоревший зомби: boss_ash с моргающими глазами → рассыпание хлопьями (без текста). */
  private drawAshZombie(ctx: CanvasRenderingContext2D, z: ZombieInstance): void {
    const scale = z.def.scale ?? 1;
    const size = 150 * scale;
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r);
    const pose = ashPose(z.stateT);
    if (pose.phase === "charred") this.drawContactShadow(ctx, z.x, fy, 34 * scale, 10 * scale);
    ctx.save();
    ctx.globalAlpha = pose.alpha;
    ctx.translate(z.x + (pose.phase === "crumble" ? Math.sin(this.time * 70 + z.phase) * 2 * scale : 0), fy);
    ctx.rotate(Math.sin(this.time * 36 + z.phase) * 0.025);
    if (pose.phase === "crumble") ctx.scale(1 - (1 - pose.alpha) * 0.08, 1 - (1 - pose.alpha) * 0.05);
    this.assets.drawUnitAnchored(ctx, "boss_ash", 0, 0, size, size);
    if (pose.phase === "charred" && pose.eyeOpen > 0.2) {
      ctx.fillStyle = "#FFE082";
      ctx.shadowColor = "#FFB300";
      ctx.shadowBlur = 10;
      for (const ex of [-0.03, 0.055]) {
        ctx.beginPath();
        ctx.ellipse(ex * size, -size * (0.52 + ex * 0.2), size * 0.028, size * 0.045 * pose.eyeOpen, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  private drawZombie(ctx: CanvasRenderingContext2D, z: ZombieInstance): void {
    if (z.state === "ash") {
      this.drawAshZombie(ctx, z);
      return;
    }
    const scale = z.def.scale ?? 1;
    const size = 150 * scale;
    const k = size / 320;
    const swim = !!z.inWater;
    const swimBob = swim ? Math.sin(z.animT * 3.6 + z.phase) * 4.5 : 0;
    const fy = rowFootY(this.geom, z.r) + roofSlopeOffsetY(this.loc, z.x, this.geom, z.r) + swimBob;

    if (!swim && z.state !== "mowed") {
      this.drawContactShadow(ctx, z.x, fy, 38 * scale, 12 * scale);
    }
    if (swim && z.state !== "mowed") {
      this.drawWaterRipples(ctx, z.x, rowFootY(this.geom, z.r) - 10, 42 * scale, z.phase);
    }

    const res = resolveZombieRig(z.def.id, z.armor, z.maxArmor, z.sled, armorStage);
    const pose = computeZombiePose({
      rigBase: res.base,
      state: z.state,
      animT: z.animT,
      eatPhase: z.eatPhase,
      stateT: z.stateT,
      stateDur: z.stateDur,
      giant: z.def.id === "boss_mega_gargantuar" || z.def.id === "boss_super_snowmobile",
      vehicle: z.sled || z.def.id === "boss_super_snowmobile" || res.base === "boss_pool_ducky",
      inWater: swim,
      ducky: res.base === "boss_pool_ducky",
    });

    let rot = pose.bodyRot;
    let alpha = pose.alpha;
    if (z.state === "mowed") {
      rot = z.mowedRot ?? 0;
    }
    const duckyFloat = swim && res.base === "boss_pool_ducky" && z.state !== "tangled";
    const shakeX = z.state === "shake" ? Math.sin(z.animT * 70) * 4 * scale : 0;
    const offsetY =
      z.state === "mowed"
        ? z.mowedOffsetY ?? 0
        : duckyFloat
          ? 5 * scale + Math.sin(z.animT * 3.4 + z.phase) * 2.2 * scale
          : swim
            ? 24 * scale
            : 0;

    ctx.save();
    if (swim && z.state !== "mowed") {
      // Отсечение по линии воды waterCutY (бассейн, ТЗ §8.4; уточка плывёт чуть выше по ватерлинии)
      const waterCutY = rowFootY(this.geom, z.r) - (duckyFloat ? 4 : 10);
      ctx.beginPath();
      ctx.rect(z.x - size * 1.2, waterCutY - size * 1.4, size * 2.4, size * 1.4);
      ctx.clip();
    }
    ctx.translate(z.x + shakeX, fy + offsetY);
    ctx.rotate(rot);
    this.assets.tintKey = z.hypno ? "hypno" : null;

    const layers = buildZombieRigLayers(res.base, res.stage, pose.tracks, {
      armLost: !!z.armLost && !z.def.smash,
      headLost: !!z.headLost,
    });
    const drawn =
      res.rigged && layers.length > 0
        ? this.rig.drawSkinnedRig(ctx, layers, 0, -0.4 * size + pose.sink * k, pose.tracks, pose.time, {
            base: res.base,
            scale: k,
            loop: pose.loop,
            alpha,
            ease: pose.loop ? easeInOutSine : undefined,
          })
        : 0;

    if (drawn === 0) {
      // Fallback на цельный спрайт (если слоёв нет): _headless/_armless/_d1/_d2, как раньше.
      const baseId = res.fallbackId;
      let spriteId = baseId;
      if (z.headLost && this.assets.get(`${baseId}_headless`)) spriteId = `${baseId}_headless`;
      else if (z.armLost && !z.def.smash && this.assets.get(`${baseId}_armless`)) spriteId = `${baseId}_armless`;
      else if (res.stage && this.assets.get(`${baseId}${res.stage}`)) spriteId = `${baseId}${res.stage}`;
      ctx.globalAlpha = alpha;
      if (z.headLost && !spriteId.endsWith("_headless")) {
        ctx.beginPath();
        ctx.rect(-size * 0.7, -size * 0.6, size * 1.4, size * 0.8);
        ctx.clip();
      }
      this.assets.drawUnitAnchored(ctx, spriteId, 0, 0, size, size);
    }
    this.assets.tintKey = null;
    ctx.restore();

    // Передний гребень волны бассейна поверх утопленной нижней части
    if (swim && z.state !== "mowed") {
      const waterY = rowFootY(this.geom, z.r) - 10;
      ctx.save();
      ctx.globalAlpha = alpha * 0.82;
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
    if (tint && alpha > 0.15) {
      ctx.save();
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.ellipse(z.x, fy + offsetY - size * 0.45, size * 0.28, size * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Заморозка: ледяная глыба у ног (вместо текста/полос)
    if (z.freeze > 0 && z.state !== "mowed") {
      const iw = size * 0.52;
      const ih = size * 0.44;
      const ix = z.x - iw / 2;
      const iy = fy + offsetY - ih;
      ctx.save();
      ctx.globalAlpha *= 0.72;
      const ig = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
      ig.addColorStop(0, "rgba(225, 245, 255, 0.78)");
      ig.addColorStop(0.5, "rgba(144, 214, 255, 0.42)");
      ig.addColorStop(1, "rgba(84, 160, 220, 0.62)");
      ctx.fillStyle = ig;
      ctx.strokeStyle = "rgba(240, 252, 255, 0.9)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ix + iw * 0.16, iy + ih);
      ctx.lineTo(ix + iw * 0.06, iy + ih * 0.38);
      ctx.lineTo(ix + iw * 0.3, iy + 4);
      ctx.lineTo(ix + iw * 0.72, iy);
      ctx.lineTo(ix + iw * 0.94, iy + ih * 0.34);
      ctx.lineTo(ix + iw * 0.9, iy + ih);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Масло прилипает спрайтом на голову 3.5 с (ТЗ §8.3, этап 4.6)
    if (z.butter > 0 && this.assets.get("butter")) {
      ctx.save();
      ctx.translate(z.x, fy + offsetY - size * 0.82);
      ctx.rotate(-0.12 + Math.sin(this.time * 6 + z.phase) * 0.08);
      this.assets.drawCentered(ctx, "butter", 0, 0, 34 * scale, 34 * scale);
      ctx.restore();
    }
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, pr: Projectile): void {
    if (pr.t < 0) return;
    if (pr.kind === "imp") {
      // Летящий мини-имп (вращается в полёте), мягкая тень на земле
      const sz = 150 * 0.72;
      this.drawContactShadow(ctx, pr.x, pr.ty - 2, 30, 9);
      ctx.save();
      ctx.translate(pr.x, pr.y - sz * 0.42);
      ctx.rotate(pr.reflected ? -(pr.rot ?? 0) : (pr.rot ?? 0) * 0.6);
      this.assets.drawCentered(ctx, "boss_mini_imp", 0, 0, sz, sz);
      ctx.restore();
      return;
    }
    if (pr.kind === "lob") {
      const id = pr.spriteId ?? (pr.slow ? "winter_melon_proj" : pr.butter ? "butter" : pr.aoe ? "melon" : "cabbage");
      const base = id === "butter" ? 44 : id === "kernel" ? 42 : id === "cabbage" ? 62 : 72;
      // Высота над землёй → масштаб на вершине дуги и мягкая тень под снарядом
      const groundY = pr.groundY ?? pr.ty + 42;
      const h = Math.max(0, groundY - 20 - pr.y);
      const sc = 1 + 0.25 * clamp01(h / Math.max(1, pr.arcH ?? 1));
      ctx.save();
      ctx.globalAlpha *= clamp01(1 - h / 420) * 0.55;
      this.drawContactShadow(ctx, pr.x, groundY - 14, 20 * sc, 6 * sc);
      ctx.restore();
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.rot ?? 0);
      this.assets.drawCentered(ctx, id, 0, 0, base * sc, base * sc);
      ctx.restore();
      return;
    }
    if (pr.bowl) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.rot ?? 0);
      this.assets.drawCentered(ctx, "wall_nut", 0, 0, 58, 58);
      ctx.restore();
      return;
    }
    const map: Record<Projectile["kind"], [string, number]> = {
      homing: ["spike_proj", 32],
      snow: ["snow_pea_proj", 34],
      fire: ["pea", 38],
      snowball: ["snowball_boss", 48],
      star: [pr.spriteId ?? "star_proj", pr.spriteId === "fume" ? 46 : 36],
      pea: ["pea", 34],
      lob: ["cabbage", 48],
      imp: ["boss_mini_imp", 108],
    };
    const [id, sz] = map[pr.kind];
    if (pr.kind === "fire") {
      ctx.save();
      ctx.shadowColor = "#FF6D00";
      ctx.shadowBlur = 16;
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.rot ?? 0);
      this.assets.drawCentered(ctx, id, 0, 0, sz, sz);
      ctx.restore();
    } else if (pr.kind === "star" || pr.kind === "homing") {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.rot ?? 0);
      this.assets.drawCentered(ctx, id, 0, 0, sz, sz);
      ctx.restore();
    } else {
      this.assets.drawCentered(ctx, id, pr.x, pr.y, sz, sz);
    }
  }

  /** Ледяная полоса по ряду от саней: светлый блик + иней. */
  private drawIceTrail(ctx: CanvasRenderingContext2D, r: number): void {
    const tr = this.iceTrails[r];
    if (!tr || tr.alpha <= 0.01) return;
    const x0 = Math.max(this.geom.gridX - 30, tr.L);
    const x1 = Math.min(this.geom.gridX + this.geom.gridW + 40, tr.R);
    if (x1 <= x0) return;
    const fy = rowFootY(this.geom, r);
    ctx.save();
    ctx.globalAlpha = tr.alpha * 0.6;
    const g = ctx.createLinearGradient(0, fy - 26, 0, fy + 8);
    g.addColorStop(0, "rgba(225, 245, 255, 0.75)");
    g.addColorStop(0.6, "rgba(144, 214, 255, 0.55)");
    g.addColorStop(1, "rgba(225, 245, 255, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse((x0 + x1) / 2, fy - 8, Math.max(10, (x1 - x0) / 2), 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = tr.alpha * 0.85;
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0 + 8, fy - 12);
    ctx.lineTo(x1 - 8, fy - 14);
    ctx.stroke();
    ctx.restore();
  }

  /** Волна огня Перца-Хлама вдоль ряда: языки пламени от начала до фронта волны. */
  private drawFireWaves(ctx: CanvasRenderingContext2D): void {
    for (const fw of this.fireWaves) {
      const k = clamp01(fw.t / fw.dur);
      const fy = rowFootY(this.geom, fw.r);
      const front = this.geom.gridX + this.geom.gridW * easeOutQuad(Math.min(1, k * 1.35));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let x = this.geom.gridX + 10; x <= front; x += 34) {
        const tail = Math.max(0.15, 1 - Math.abs(front - x) / (this.geom.gridW * 0.45));
        const flick = 0.7 + 0.3 * Math.sin(this.time * 26 + x * 0.07 + fw.t * 18);
        const hgt = (46 + 26 * Math.sin(x * 0.05 + this.time * 9)) * tail * flick * (1 - k * 0.5);
        this.drawGlow(ctx, "255,140,60", x, fy - 24 - hgt * 0.12, 34, Math.max(10, hgt), 0.72);
      }
      ctx.restore();
    }
  }

  /** Ударные кольца взрывов и приземлений + короткая вспышка в эпицентре. */
  private drawShockwaves(ctx: CanvasRenderingContext2D): void {
    for (const sw of this.shockwaves) {
      const k = clamp01(sw.t / sw.dur);
      const rad = sw.r * easeOutQuad(k);
      if (k < 0.5) {
        const fl = 1 - k / 0.5;
        this.drawGlow(ctx, "255,240,200", sw.x, sw.y, sw.r * (0.45 + 0.25 * k), sw.r * (0.3 + 0.18 * k), fl * 0.55);
      }
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 7 * (1 - k) + 1.5;
      ctx.beginPath();
      ctx.ellipse(sw.x, sw.y, rad, rad * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Украденный Магнитом металл: летит по кривой к растению 0.45 с. */
  private drawMagnetFlies(ctx: CanvasRenderingContext2D): void {
    for (const mf of this.magnetFlies) {
      const k = clamp01(mf.t / mf.dur);
      const e = easeOutQuad(k);
      const x = lerp(mf.sx, mf.tx, e);
      const y = lerp(mf.sy, mf.ty, e) - Math.sin(k * Math.PI) * 70;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(k * Math.PI * 3);
      ctx.scale(1 - 0.3 * k, 1 - 0.3 * k);
      this.assets.drawCentered(ctx, mf.sprite, 0, 0, mf.size, mf.size);
      ctx.restore();
    }
  }

  /** Кофе-боб мягко опускается на спящий гриб за 0.8 с. */
  private drawCoffeeFx(ctx: CanvasRenderingContext2D): void {
    for (const cf of this.coffeeFx) {
      const k = clamp01(cf.t / cf.dur);
      const y = cf.y + 40 - (1 - easeOutQuad(k)) * 150;
      ctx.save();
      ctx.translate(cf.x, y);
      ctx.rotate(Math.sin(k * Math.PI * 2) * 0.25);
      this.assets.drawCentered(ctx, "coffee_bean", 0, 0, 48, 48);
      ctx.restore();
    }
  }

  /** Глобальная вспышка заморозки Ледогриба (0.55 с). */
  private drawFrost(ctx: CanvasRenderingContext2D): void {
    if (this.frostT <= 0) return;
    const k = clamp01(this.frostT / 0.55);
    ctx.save();
    ctx.globalAlpha = k * 0.42;
    ctx.fillStyle = "#B3E5FC";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.restore();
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

    // 2. Рваный облачный край: 3 слоя клубов (через кэшированный текстурный спрайт, без градиентов в кадре)
    for (let layer = 0; layer < 3; layer++) {
      const count = this.touchMode ? 12 : 18;
      for (let i = 0; i < count; i++) {
        const seed = layer * 37.1 + i * 9.7;
        const wob = Math.sin(t * (0.22 + layer * 0.1) + seed) * 34;
        const cx = left - 50 + layer * 70 + ((i * 67) % 150) + wob;
        const cy = ((i * 113 + layer * 57) % 940) - 20;
        const rad = 130 + ((i * 41 + layer * 29) % 90);
        const alpha = 0.16 + layer * 0.08;
        this.drawGlow(ctx, "238,249,255", cx, cy, rad, rad, alpha, "source-over");
      }
    }

    // 3. Плотная пелена справа: крупные клубы до правого края экрана
    const fogRightCount = this.touchMode ? 8 : 12;
    for (let i = 0; i < fogRightCount; i++) {
      const cx = CANVAS_W - 110 - (i % 3) * 60 + Math.sin(t * 0.16 + i * 1.9) * 24;
      const cy = 20 + i * 80 + ((i * 37) % 30);
      const rad = 190 + (i % 3) * 24;
      this.drawGlow(ctx, "236,247,255", cx, cy, rad, rad, 0.56, "source-over");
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

  /** Трёхслойный снег: дальний мелкий/медленный, средний, ближний крупный/быстрый; один путь на слой. */
  private drawSnow(ctx: CanvasRenderingContext2D): void {
    const t = this.time;
    const layers: readonly { n: number; seed: number; spd: number; drift: number; rMin: number; rMax: number; alpha: number; sway: number }[] = [
      { n: 26, seed: 0, spd: 38, drift: 10, rMin: 1.1, rMax: 1.9, alpha: 0.42, sway: 10 },
      { n: 26, seed: 31, spd: 66, drift: 18, rMin: 1.8, rMax: 2.8, alpha: 0.6, sway: 18 },
      { n: 18, seed: 67, spd: 102, drift: 30, rMin: 2.8, rMax: 4.2, alpha: 0.78, sway: 26 },
    ];
    const density = this.touchMode ? 0.6 : 1;
    ctx.save();
    for (const L of layers) {
      const count = Math.max(8, Math.round(L.n * density));
      ctx.fillStyle = `rgba(255,255,255,${L.alpha})`;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const s = i + L.seed;
        const spd = L.spd * (0.85 + (0.3 * ((s * 7919) % 100)) / 100);
        const r = L.rMin + (L.rMax - L.rMin) * (((s * 104729) % 97) / 97);
        const sx = (((s * 217 + t * spd * 0.35 + Math.sin(t * 0.9 + s * 1.7) * L.sway) % CANVAS_W) + CANVAS_W) % CANVAS_W;
        const sy = (((s * 139 + t * spd) % CANVAS_H) + CANVAS_H) % CANVAS_H;
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();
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

  private wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (!cur || ctx.measureText(test).width <= maxW) {
        cur = test;
      } else {
        lines.push(cur);
        cur = w;
        if (lines.length >= maxLines) break;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    else if (lines.length === maxLines && cur) {
      // Обрезали описание — добавляем многоточие к последней строке
      let last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = `${last}…`;
    }
    return lines;
  }

  /** Тултип карточки: имя, цена, перезарядка и строка альманаха. */
  private drawCardTooltip(ctx: CanvasRenderingContext2D, slot: SeedSlot, anchorX: number, topY: number): void {
    const def = PLANTS[slot.id];
    if (!def) return;
    const desc = (PLANT_ALMANAC[slot.id] ?? "").replace(/\s+/g, " ");
    const pad = 12;
    const w = 320;
    ctx.save();
    ctx.font = this.hudFont(14, "normal");
    const lines = this.wrapText(ctx, desc, w - pad * 2, 4);
    const lineH = 18;
    const h = pad + 22 + 20 + lines.length * lineH + pad - 4;
    const x = Math.max(8, Math.min(CANVAS_W - w - 8, anchorX - w / 2));
    const y = topY;
    ctx.fillStyle = "rgba(43, 26, 18, 0.95)";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#D7A86E";
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#FFE082";
    ctx.font = this.hudFont(17);
    ctx.fillText(def.name, x + pad, y + pad + 16);
    ctx.font = this.hudFont(14, "normal");
    ctx.fillStyle = "#FFD54F";
    const cdNote = slot.cd > 0 ? ` · Перезарядка: ${slot.cd.toFixed(1)} с` : "";
    ctx.fillText(`Цена: ${def.cost} солнца · Кулдаун: ${def.cd} с${cdNote}`, x + pad, y + pad + 36);
    ctx.fillStyle = "#E1F5FE";
    lines.forEach((ln, i) => ctx.fillText(ln, x + pad, y + pad + 55 + i * lineH));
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
      // Тултип карточки при наведении мышью (на таче скрываем, чтобы не перекрывать верхний ряд грядок)
      if (!this.touchMode && !this.paused && this.mouse.y >= 16 && this.mouse.y <= 118 && this.mouse.x >= sx && this.mouse.x < sx + this.seeds.length * cw) {
        const hi = Math.floor((this.mouse.x - sx) / cw);
        const hslot = this.seeds[hi];
        if (hslot) this.drawCardTooltip(ctx, hslot, sx + hi * cw + (cw - 6) / 2, 124);
      }
    }

    // --- Кнопка лопаты ---
    this.drawWoodPanel(ctx, 1030, 16, 92, 98, 14, this.shovelActive);
    this.assets.drawCentered(ctx, "shovel", 1076, 56, 62, 62);
    this.drawOutlinedText(ctx, "Лопата", 1076, 102, "#FFE082", this.hudFont(14), "#2b1a12", 3);

    // --- Кнопки справа сверху (без эмодзи) ---
    const drawBtn = (x: number, y: number, w: number, h: number, text: string, active = false, fontPx = 17) => {
      this.drawWoodPanel(ctx, x, y, w, h, 12, active);
      this.drawOutlinedText(ctx, text, x + w / 2, y + Math.round(h * 0.62), "#FFE082", this.hudFont(fontPx), "#2b1a12", 4);
    };
    drawBtn(1152, 16, 126, 50, `Скорость ×${this.speedMul}`, this.speedMul > 1);
    drawBtn(1290, 16, 126, 50, sound.muted ? "Звук: выкл" : "Звук: вкл", false);
    drawBtn(1428, 16, 150, 50, "В меню", false);
    drawBtn(1370, 72, 208, 42, music.muted ? "Музыка: выкл" : "Музыка: вкл", !music.muted, 15);

    // --- Пауза (Space / кнопка) и счётчик монет ---
    drawBtn(14, 846, 150, 46, this.paused ? "Продолжить" : "Пауза", this.paused, 17);
    this.drawWoodPanel(ctx, 176, 846, 132, 46, 12);
    this.drawCoin(ctx, 201, 869, 14, this.uiTime * 2.4);
    this.drawOutlinedText(ctx, String(this.coins), 226, 877, "#FFE082", 'bold 20px Georgia, "Times New Roman", serif', "#2b1a12", 4, "left");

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
    const survSave = !won && this.level.id === 41 ? loadSurvival(this.loc) : null;
    const canContinue = !!survSave && survSave.stage > 0;
    drawEndBtn(CANVAS_W / 2 - bw - 24, "Играть снова");
    drawEndBtn(
      CANVAS_W / 2 + 24,
      canContinue ? `Продолжить (этап ${(survSave?.stage ?? 0) + 1})` : won && this.level.id < 40 ? "Следующий уровень" : "В меню"
    );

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
      if (this.state === "lost" && this.level.id === 41) {
        const save = loadSurvival(this.loc);
        if (save && save.stage > 0 && this.cb.onContinueSurvival) {
          this.cb.onContinueSurvival();
          return true;
        }
      }
      if (this.state === "won" && this.level.id < 40 && this.cb.onNext) this.cb.onNext(this.level.id + 1);
      else this.cb.onExit();
      return true;
    }
    return false;
  }
}
