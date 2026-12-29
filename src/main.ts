import "./styles.css";
import { AssetLoader } from "./assets/AssetLoader";
import { LEVELS, type LocationId, getUnlockedPlants, getMaxSeedSlots } from "./config/levels";
import { CANVAS_H, CANVAS_W } from "./game/grid";
import { GameEngine, type GameEngineOptions } from "./game/GameEngine";
import { MainMenu, loadProgress, saveProgress } from "./menu/MainMenu";
import { sound } from "./audio/SoundManager";
import { music } from "./audio/MusicPlayer";

const app = document.getElementById("app")!;
app.innerHTML = "";

const canvas = document.createElement("canvas");
canvas.style.cssText = "display:none;touch-action:none;";
app.appendChild(canvas);

const rotateHint = document.createElement("div");
rotateHint.innerHTML = '<div style="font-size:64px">📱↻</div><div>Поверни устройство горизонтально</div>';
rotateHint.style.cssText =
  "position:fixed;inset:0;z-index:50;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(6,11,24,.94);color:#ffe082;font:700 18px Segoe UI,Arial,sans-serif;text-align:center;padding:24px;pointer-events:none";
document.body.appendChild(rotateHint);

const assets = new AssetLoader();
let game: GameEngine | null = null;
let menu: MainMenu | null = null;

function viewportSize(): { vw: number; vh: number } {
  const vv = window.visualViewport;
  return {
    vw: Math.max(1, Math.round(vv ? vv.width : window.innerWidth)),
    vh: Math.max(1, Math.round(vv ? vv.height : window.innerHeight)),
  };
}

function resizeCanvas(): void {
  const { vw, vh } = viewportSize();
  const scale = Math.min(vw / CANVAS_W, vh / CANVAS_H);
  canvas.style.width = `${Math.floor(CANVAS_W * scale)}px`;
  canvas.style.height = `${Math.floor(CANVAS_H * scale)}px`;
  rotateHint.style.display = game && vh > vw ? "flex" : "none";
}

window.addEventListener("resize", resizeCanvas);
window.visualViewport?.addEventListener("resize", resizeCanvas);
window.addEventListener("orientationchange", () => setTimeout(resizeCanvas, 120));

function toCanvasCoords(e: PointerEvent | MouseEvent): { x: number; y: number } {
  const rc = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rc.left) / rc.width) * CANVAS_W,
    y: ((e.clientY - rc.top) / rc.height) * CANVAS_H,
  };
}

function recordWin(levelId: number): void {
  const prog = loadProgress();
  if (!prog.completed.includes(levelId)) prog.completed.push(levelId);
  if (levelId <= 40) prog.unlocked = Math.max(prog.unlocked, Math.min(40, levelId + 1));
  saveProgress(prog);
}

function stopGame(): void {
  if (game) {
    game.stop();
    game = null;
  }
  canvas.style.display = "none";
  rotateHint.style.display = "none";
}

function exitToMenu(): void {
  stopGame();
  menu?.show();
}

function launchGame(
  levelId: number,
  customDeck: string[] | undefined,
  survivalLoc: LocationId = "pool",
  opts: GameEngineOptions = {}
): void {
  stopGame();
  menu?.hide();
  canvas.style.display = "block";
  game = new GameEngine(
    canvas,
    assets,
    levelId,
    {
      onExit: exitToMenu,
      onWin: recordWin,
      onNext: (nextId) => startLevel(nextId, survivalLoc),
      onContinueSurvival: () => startLevel(41, survivalLoc, false, true),
    },
    customDeck,
    survivalLoc,
    opts
  );
  resizeCanvas();
  game.start();
  (window as unknown as { __avbGame?: GameEngine }).__avbGame = game;
}

function startLevel(levelId: number, survivalLoc: LocationId = "pool", skipChooser = false, resumeSurvival = false): void {
  stopGame();
  const isSurvival = levelId === 41;
  const lv = isSurvival ? null : LEVELS[Math.max(0, Math.min(39, levelId - 1))];
  const unlocked = getUnlockedPlants(levelId);
  const prog = loadProgress();
  const maxSlots = getMaxSeedSlots(levelId, prog.allOpen, prog.boughtSlots ?? 0);
  const params = new URLSearchParams(location.search);
  const skipIntro = resumeSurvival || params.get("skipIntro") === "1" || skipChooser;
  const seedChoice =
    !skipIntro && unlocked.length > maxSlots && Boolean(isSurvival || (lv && !lv.conveyor && !lv.minigame));
  // Предстартовый цикл (панорама → выбор колоды → НА СТАРТ/ВНИМАНИЕ/САЖАЙ) идёт внутри GameEngine (RoundFlow)
  launchGame(levelId, undefined, survivalLoc, { skipIntro, seedChoice, maxSlots, unlocked, resumeSurvival });
}

canvas.addEventListener("pointermove", (e) => {
  if (!game) return;
  const pt = toCanvasCoords(e);
  game.pointer(pt.x, pt.y, false, e.button, e.pointerType === "touch");
});

canvas.addEventListener("pointerdown", (e) => {
  if (!game) return;
  e.preventDefault();
  const pt = toCanvasCoords(e);
  const isTouch = e.pointerType === "touch";
  sound.resume();
  if (music.needsGestureResume()) music.play();
  if (game.state !== "play") {
    game.handleEndClick(pt.x, pt.y);
    return;
  }
  game.pointer(pt.x, pt.y, true, e.button, isTouch);
});

canvas.addEventListener("pointerup", (e) => {
  if (!game) return;
  const pt = toCanvasCoords(e);
  sound.resume();
  if (music.needsGestureResume()) music.play();
  game.pointerUp(pt.x, pt.y, e.pointerType === "touch");
});

canvas.addEventListener("pointercancel", (e) => {
  if (!game) return;
  const pt = toCanvasCoords(e);
  game.pointerUp(pt.x, pt.y, e.pointerType === "touch");
});

canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });

window.addEventListener(
  "touchend",
  () => {
    sound.resume();
    if (music.needsGestureResume()) music.play();
  },
  { passive: true }
);

window.addEventListener("keydown", (e) => {
  if (!game) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === " " || e.code === "Space") e.preventDefault();
  if (e.key === "Escape") {
    if (!game.handleKey("Escape")) exitToMenu();
    return;
  }
  if (game.handleKey(e.key)) e.preventDefault();
});

const pauseOnHide = () => {
  if (game) game.paused = true;
};

document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseOnHide();
});
window.addEventListener("pagehide", pauseOnHide);

const isCap = Boolean((window as unknown as { Capacitor?: unknown }).Capacitor);
if (
  typeof navigator !== "undefined" &&
  "serviceWorker" in navigator &&
  !isCap &&
  (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

assets
  .loadAll()
  .then(() => {
    menu = new MainMenu((lvl, survLoc) => {
      sound.resume();
      startLevel(lvl, survLoc ?? "pool");
    });
    const params = new URLSearchParams(location.search);
    const qLvl = Number(params.get("level"));
    if (qLvl >= 1 && qLvl <= 41) {
      // ?skipIntro=1 — сразу в бой (e2e); без него играет предстартовый цикл (панорама → колода → баннеры)
      startLevel(qLvl, (params.get("loc") as LocationId) || "pool");
    }
    resizeCanvas();
  })
  .catch((err) => {
    app.innerHTML = `<div style="margin:40px auto;max-width:700px;color:#ff8a80;font-family:Segoe UI">Ошибка загрузки ресурсов: ${String(err)}</div>`;
  });

window.addEventListener("beforeunload", () => {
  music.pause();
});
