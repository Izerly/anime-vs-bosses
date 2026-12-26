import "./styles.css";
import { AssetLoader } from "./assets/AssetLoader";
import { LEVELS, type LocationId, getUnlockedPlants, getMaxSeedSlots } from "./config/levels";
import { CANVAS_H, CANVAS_W } from "./game/grid";
import { GameEngine } from "./game/GameEngine";
import { SeedChooserOverlay } from "./game/SeedChooser";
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
let chooser: SeedChooserOverlay | null = null;

function resizeCanvas(): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const scale = Math.min(vw / CANVAS_W, vh / CANVAS_H);
  canvas.style.width = `${Math.floor(CANVAS_W * scale)}px`;
  canvas.style.height = `${Math.floor(CANVAS_H * scale)}px`;
  rotateHint.style.display = game && vh > vw ? "flex" : "none";
}

window.addEventListener("resize", resizeCanvas);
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
  if (chooser) {
    chooser.destroy();
    chooser = null;
  }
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

function launchGame(levelId: number, customDeck?: string[], survivalLoc: LocationId = "pool"): void {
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
    },
    customDeck,
    survivalLoc
  );
  resizeCanvas();
  game.start();
  (window as unknown as { __avbGame?: GameEngine }).__avbGame = game;
}

function startLevel(levelId: number, survivalLoc: LocationId = "pool", skipChooser = false): void {
  stopGame();
  const isSurvival = levelId === 41;
  const lv = isSurvival ? null : LEVELS[Math.max(0, Math.min(39, levelId - 1))];
  const unlocked = getUnlockedPlants(levelId);
  const prog = loadProgress();
  const maxSlots = getMaxSeedSlots(levelId, prog.allOpen, prog.boughtSlots ?? 0);
  const params = new URLSearchParams(location.search);
  const skipIntro = params.get("skipIntro") === "1" || skipChooser;
  const needsChooser =
    !skipIntro &&
    unlocked.length > maxSlots &&
    (isSurvival || (lv && !lv.conveyor && !lv.minigame));

  if (needsChooser) {
    const loc = isSurvival ? survivalLoc : lv!.loc;
    const title = isSurvival ? `Выживание (${loc})` : `Уровень ${lv!.id}. ${lv!.title}`;
    menu?.hide();
    chooser = new SeedChooserOverlay(
      unlocked,
      loc,
      title,
      maxSlots,
      (deck) => launchGame(levelId, deck, survivalLoc),
      exitToMenu,
      lv?.waves ?? [],
      lv?.fog ?? false
    );
    return;
  }
  launchGame(levelId, undefined, survivalLoc);
}

canvas.addEventListener("pointermove", (e) => {
  if (game) {
    const pt = toCanvasCoords(e);
    game.pointer(pt.x, pt.y, false);
  }
});

canvas.addEventListener("pointerdown", (e) => {
  if (!game) return;
  e.preventDefault();
  const pt = toCanvasCoords(e);
  sound.resume();
  if (game.state !== "play") {
    game.handleEndClick(pt.x, pt.y);
    return;
  }
  game.pointer(pt.x, pt.y, true, e.button);
});

canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && (game || chooser)) exitToMenu();
  if (e.key === " " && game) {
    game.paused = !game.paused;
    e.preventDefault();
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && game) game.paused = true;
});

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
      startLevel(qLvl, (params.get("loc") as LocationId) || "pool", true);
    }
    resizeCanvas();
  })
  .catch((err) => {
    app.innerHTML = `<div style="margin:40px auto;max-width:700px;color:#ff8a80;font-family:Segoe UI">Ошибка загрузки ресурсов: ${String(err)}</div>`;
  });

window.addEventListener("beforeunload", () => {
  music.pause();
});
