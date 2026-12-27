import { TIMINGS } from "../config/timings";
import { easeInOutCubic } from "./motion";

/** Фазы раунда из ТЗ §8.1. */
export type RoundPhase =
  | "intro_pan_right"
  | "seed_choose"
  | "intro_pan_left"
  | "ready_set_plant"
  | "play"
  | "won"
  | "lost";

export type ReadyBanner = "none" | "ready" | "set" | "plant";

/** Виртуальная камера: сдвиг вправо и лёгкий зум, чтобы показать правый край сцены (ТЗ §8.1). */
export const CAMERA_SHIFT_PX = 240;
export const CAMERA_ZOOM = 1.04;

const ROUND = TIMINGS.round;
const READY_TOTAL = ROUND.readySec + ROUND.setSec + ROUND.plantSec;

export const READY_BANNER_LABEL: Record<ReadyBanner, string> = {
  none: "",
  ready: "НА СТАРТ!",
  set: "ВНИМАНИЕ!",
  plant: "САЖАЙ!",
};

/** Какой баннер показывать в секунду `phaseT` фазы ready_set_plant. */
export function readyBannerAt(phaseT: number): ReadyBanner {
  if (phaseT < ROUND.readySec) return "ready";
  if (phaseT < ROUND.readySec + ROUND.setSec) return "set";
  if (phaseT < READY_TOTAL) return "plant";
  return "none";
}

export interface RoundFlowOptions {
  /** Пропустить заставку и сразу начать бой (?skipIntro=1 и автотесты). */
  skipIntro?: boolean;
}

/**
 * Конечный автомат запуска уровня: pan вправо → выбор семян → pan влево →
 * «НА СТАРТ! / ВНИМАНИЕ! / САЖАЙ!» → play → won/lost.
 * Этап 1: модуль готов и покрыт тестами; рендер камеры/баннеров подключается на этапе 3.
 */
export class RoundFlow {
  private _phase: RoundPhase;
  private phaseT = 0;
  private _cameraX = 0;
  private _zoom = 1;
  private _banner: ReadyBanner = "none";

  constructor(opts: RoundFlowOptions = {}) {
    this._phase = opts.skipIntro ? "play" : "intro_pan_right";
  }

  public get phase(): RoundPhase {
    return this._phase;
  }

  public get phaseTime(): number {
    return this.phaseT;
  }

  public get cameraX(): number {
    return this._cameraX;
  }

  public get zoom(): number {
    return this._zoom;
  }

  public get banner(): ReadyBanner {
    return this._banner;
  }

  public get bannerLabel(): string {
    return READY_BANNER_LABEL[this._banner];
  }

  /** Прогресс 0..1 внутри текущего баннера ready_set_plant. */
  public get bannerProgress(): number {
    if (this._banner === "none") return 0;
    const start =
      this._banner === "ready" ? 0 : this._banner === "set" ? ROUND.readySec : ROUND.readySec + ROUND.setSec;
    const len = this._banner === "plant" ? ROUND.plantSec : ROUND.setSec;
    return Math.max(0, Math.min(1, (this.phaseT - start) / len));
  }

  private enter(phase: RoundPhase): void {
    this._phase = phase;
    this.phaseT = 0;
  }

  /** Игрок нажал «В БОЙ!» в SeedChooser. */
  public confirmSeedChoose(): void {
    if (this._phase !== "seed_choose") return;
    this.enter("intro_pan_left");
  }

  /** Уровни без выбора колоды (конвейер, мини-игра, мало открытых карт): сразу проезд влево. */
  public skipSeedChoose(): void {
    if (this._phase !== "seed_choose") return;
    this.enter("intro_pan_left");
  }

  /** Пропустить оставшуюся заставку (клик по экрану / тесты). */
  public skipIntro(): void {
    if (
      this._phase === "intro_pan_right" ||
      this._phase === "seed_choose" ||
      this._phase === "intro_pan_left" ||
      this._phase === "ready_set_plant"
    ) {
      this._cameraX = 0;
      this._zoom = 1;
      this._banner = "none";
      this.enter("play");
    }
  }

  /** Перевести раунд в won/lost (вызывается из GameEngine). */
  public finish(outcome: "won" | "lost"): void {
    this._cameraX = 0;
    this._zoom = 1;
    this._banner = "none";
    this.enter(outcome);
  }

  /** Сброс в начало (рестарт уровня). */
  public reset(skipIntro = false): void {
    this._cameraX = 0;
    this._zoom = 1;
    this._banner = "none";
    this.enter(skipIntro ? "play" : "intro_pan_right");
  }

  public update(dt: number): RoundPhase {
    this.phaseT += dt;
    switch (this._phase) {
      case "intro_pan_right": {
        const u = Math.min(1, this.phaseT / ROUND.introPanRightSec);
        const e = easeInOutCubic(u);
        this._cameraX = CAMERA_SHIFT_PX * e;
        this._zoom = 1 + (CAMERA_ZOOM - 1) * e;
        if (u >= 1) {
          this._cameraX = CAMERA_SHIFT_PX;
          this._zoom = CAMERA_ZOOM;
          this.enter("seed_choose");
        }
        break;
      }
      case "seed_choose":
        this._cameraX = CAMERA_SHIFT_PX;
        this._zoom = CAMERA_ZOOM;
        break;
      case "intro_pan_left": {
        const u = Math.min(1, this.phaseT / ROUND.introPanLeftSec);
        const e = easeInOutCubic(u);
        this._cameraX = CAMERA_SHIFT_PX * (1 - e);
        this._zoom = 1 + (CAMERA_ZOOM - 1) * (1 - e);
        if (u >= 1) {
          this._cameraX = 0;
          this._zoom = 1;
          this.enter("ready_set_plant");
        }
        break;
      }
      case "ready_set_plant": {
        this._banner = readyBannerAt(this.phaseT);
        if (this.phaseT >= READY_TOTAL) {
          this._banner = "none";
          this.enter("play");
        }
        break;
      }
      default:
        break;
    }
    return this._phase;
  }
}
