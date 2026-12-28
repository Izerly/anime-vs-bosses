import { PLANTS, PLANT_ALMANAC } from "../config/plants";
import { ZOMBIES, ZOMBIE_ALMANAC } from "../config/zombies";
import { LEVELS, LOCATIONS, type LocationId } from "../config/levels";
import { getUnitSpriteUrl } from "../assets/AssetLoader";
import { sound } from "../audio/SoundManager";
import { music } from "../audio/MusicPlayer";

export interface SaveProgress {
  unlocked: number;
  completed: number[];
  allOpen: boolean;
  coins: number;
  boughtSlots: number;
  shopItems: string[];
}

const SAVE_KEY = "avb_progress_v2";

export function loadProgress(): SaveProgress {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        unlocked: parsed.unlocked ?? 1,
        completed: Array.isArray(parsed.completed) ? parsed.completed : [],
        allOpen: !!parsed.allOpen,
        coins: parsed.coins ?? 0,
        boughtSlots: parsed.boughtSlots ?? 0,
        shopItems: Array.isArray(parsed.shopItems) ? parsed.shopItems : [],
      };
    }
  } catch {
    // ignore
  }
  return { unlocked: 1, completed: [], allOpen: false, coins: 0, boughtSlots: 0, shopItems: [] };
}

export function saveProgress(p: SaveProgress): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(p));
  } catch {
    // ignore
  }
}

export function isLevelUnlocked(p: SaveProgress, id: number): boolean {
  return p.allOpen || id <= p.unlocked;
}

interface SnowFlake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  ph: number;
}

interface Confetti {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
  rot: number;
}

export class MainMenu {
  private root: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onStart: (levelId: number, survivalLoc?: LocationId) => void;
  public visible = true;
  private screen: "home" | "map" | "alma" = "home";
  private mapLoc: LocationId = "yard";
  private almaTab: "plants" | "zombies" = "plants";
  private snow: SnowFlake[] = [];
  private conf: Confetti[] = [];
  private mouse = { x: -999, y: -999 };
  private garlandBulbs: HTMLButtonElement[] = [];
  private eqBars: HTMLSpanElement[] = [];
  private playBtn: HTMLButtonElement | null = null;
  private titleEl: HTMLDivElement | null = null;
  private raf = 0;
  private last = 0;
  private toastEl: HTMLDivElement | null = null;
  private toastT = 0;

  constructor(onStart: (levelId: number, survivalLoc?: LocationId) => void) {
    this.onStart = onStart;
    this.root = document.createElement("div");
    this.root.className = "mm";
    this.root.innerHTML = `
      <div class="stars"></div><div class="moon"></div>
      <div class="ground"></div>
      <div class="house"><div class="win w1"></div><div class="win w2"></div><div class="door"></div><div class="smoke"></div></div>
      <div class="tree">
        <div class="star">★</div>
        <div class="trunk"></div>
        <div class="tier t1"></div><div class="tier t2"></div><div class="tier t3"></div><div class="cap"></div>
      </div>
      <div class="gift" style="right: 30%; bottom: 9%; background:#d32f2f"></div>
      <div class="gift" style="right: 25%; bottom: 8%; width:46px; height:38px; background:#1e88e5"></div>
      <div class="gift" style="right: 33%; bottom: 8%; width:42px; height:34px; background:#2e7d32"></div>
      <img class="dog" src="${getUnitSpriteUrl("meme_dog")}" alt="Чёрный Пёс" />
      <img class="sunny" src="${getUnitSpriteUrl("sunflower")}" alt="Подсолнух-тян" />
      <div class="garland"><div class="wire"></div></div>
      <canvas class="snow"></canvas>
      <div class="ui">
        <div class="board">
          <h1>ANIME <span style="color:#9be7ff">vs.</span> BOSSES</h1>
          <div class="sub">New Year Edition · PvZ Style</div>
          <span class="ice"></span>
        </div>
        <div class="btns">
          <button class="btn primary" data-act="play"><span class="ico">▶</span><span class="play-label">Играть</span></button>
          <button class="btn" data-act="map"><span class="ico">🗺</span>Карта уровней (4 локации / 40 уровней)</button>
          <button class="btn" data-act="survival"><span class="ico">∞</span>Выживание (бесконечные волны)</button>
          <button class="btn" data-act="alma"><span class="ico">📖</span>Альманах (тянки, пёс и BOSS-зомби)</button>
          <label class="toggle"><input type="checkbox" id="mm-allopen" /> Открыть все 40 уровней и 4 локации (Режим осмотра)</label>
        </div>
        <div class="radio">
          <div class="row">
            <button class="rbtn" id="mm-play">⏸</button>
            <button class="rbtn" id="mm-next" title="Следующая новогодняя песня">⏭</button>
            <div class="title" id="mm-track">Загрузка песни…</div>
            <span style="font-size:14px">🔊</span><input type="range" id="mm-vol" min="0" max="100" value="60" />
          </div>
          <div class="eq" id="mm-eq">${"<span></span>".repeat(14)}</div>
          <label class="filebtn" for="mm-file">🎵 Выбрать свою песню в меню</label>
          <input type="file" id="mm-file" accept=".mp3,.ogg,.wav,audio/mpeg,audio/ogg,audio/wav" />
          <div class="hint">Выбранная песня сохраняется в браузере (IndexedDB) или подхватывается из файла <code>public/assets/audio/menu_theme.mp3</code>.</div>
        </div>
      </div>
      <button class="btn small fsbtn" id="mm-fs">⛶ Во весь экран</button>
      <div class="panel" style="display:none"></div>
      <div class="overlay-msg"></div>
      <div class="credits" style="position:absolute; right:16px; bottom:12px; z-index:6; color:#9fb3d9; font-size:12px; text-align:right">Фанатский некоммерческий проект · снежинки реагируют на мышь · шары на ёлке, подарки, Пёс и тянка кликабельны</div>
    `;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector("canvas.snow")!;
    this.ctx = this.canvas.getContext("2d")!;
    this.toastEl = this.root.querySelector(".overlay-msg");

    const tree = this.root.querySelector(".tree")!;
    const orbColors = ["#e53935", "#43a047", "#1e88e5", "#ffb300", "#8e24aa", "#ff7043", "#00acc1"];
    [
      [46, 130], [68, 160], [30, 170], [62, 230], [38, 250],
      [55, 300], [46, 340], [60, 380], [40, 400], [50, 440],
    ].forEach(([lx, ty], idx) => {
      const btn = document.createElement("button");
      btn.className = "orn";
      const c = orbColors[idx % orbColors.length];
      btn.style.cssText = `left:${lx}%; top:${ty}px; background:radial-gradient(circle at 35% 30%, #fff, ${c} 55%, #000 140%);`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        btn.classList.remove("pop");
        void btn.offsetWidth;
        btn.classList.add("pop");
        const rc = btn.getBoundingClientRect();
        this.burstConfetti(rc.left + rc.width / 2, rc.top + rc.height / 2, 26, c);
        sound.sun();
        this.toast(["Дзынь!", "Звёздочка зажглась ✨", "Пёс одобряет!", "Хлопушка!", "С Новым годом!"][idx % 5]);
      });
      tree.appendChild(btn);
    });

    this.root.querySelectorAll(".gift").forEach((gift, idx) => {
      gift.addEventListener("click", () => {
        const rc = gift.getBoundingClientRect();
        this.burstConfetti(rc.left + rc.width / 2, rc.top, 34, ["#e53935", "#ffd54f", "#69f0ae", "#40c4ff"][idx % 4]);
        sound.explosion();
        this.toast(idx === 0 ? "Внутри — мандаринка! 🍊" : idx === 1 ? "Оливье! Спасибо! 🥗" : "Сушка! 🥨");
      });
    });

    this.root.querySelector(".dog")?.addEventListener("click", () => {
      sound.bark();
      this.toast("ГАВ! Чёрный Пёс готов грызть BOSS-зомби!");
    });
    this.root.querySelector(".sunny")?.addEventListener("click", () => {
      sound.sun();
      this.toast("Подсолнух-тян желает победы! ☀");
    });

    const garland = this.root.querySelector(".garland")!;
    const gColors = ["#ff5252", "#ffd740", "#69f0ae", "#40c4ff", "#e040fb", "#ffab40"];
    for (let i = 0; i < 24; i++) {
      const b = document.createElement("button");
      b.className = "bulb";
      const col = gColors[i % gColors.length];
      b.style.color = col;
      b.style.background = col;
      b.addEventListener("click", () => {
        b.style.opacity = "1";
        sound.sun();
        const rc = b.getBoundingClientRect();
        this.burstConfetti(rc.left + rc.width / 2, rc.top + 10, 14, col);
      });
      garland.appendChild(b);
      this.garlandBulbs.push(b);
    }

    this.eqBars = Array.from(this.root.querySelectorAll("#mm-eq span"));
    this.playBtn = this.root.querySelector("#mm-play");
    this.titleEl = this.root.querySelector("#mm-track");

    this.root.addEventListener("click", (e) => {
      const target = e.target as HTMLElement;
      const actEl = target.closest<HTMLElement>("[data-act]");
      if (actEl) {
        this.act(actEl.dataset.act!);
        return;
      }
      if (target.closest("[data-back]")) {
        this.screen = "home";
        this.render();
        return;
      }
      const tabEl = target.closest<HTMLElement>("[data-tab]");
      if (tabEl) {
        this.mapLoc = tabEl.dataset.tab as LocationId;
        this.render();
        return;
      }
      const aTabEl = target.closest<HTMLElement>("[data-atab]");
      if (aTabEl) {
        this.almaTab = aTabEl.dataset.atab as "plants" | "zombies";
        this.render();
        return;
      }
      const lvlEl = target.closest<HTMLElement>("[data-lvl]");
      if (lvlEl) {
        const lvl = Number(lvlEl.dataset.lvl);
        const prog = loadProgress();
        if (!isLevelUnlocked(prog, lvl)) {
          this.toast("Уровень закрыт — включи «Режим осмотра»");
          return;
        }
        this.onStart(lvl);
        return;
      }
      const survEl = target.closest<HTMLElement>("[data-surv]");
      if (survEl) {
        this.onStart(41, survEl.dataset.surv as LocationId);
      }
    });

    this.root.querySelector<HTMLInputElement>("#mm-allopen")?.addEventListener("change", (e) => {
      const prog = loadProgress();
      prog.allOpen = (e.target as HTMLInputElement).checked;
      saveProgress(prog);
      this.refreshPlayLabel();
      this.toast(prog.allOpen ? "Все 40 уровней и 4 локации открыты!" : "Режим осмотра выключен");
      if (this.screen === "map") this.render();
    });

    this.root.querySelector("#mm-fs")?.addEventListener("click", () => {
      const docEl = document.documentElement;
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      } else {
        docEl.requestFullscreen?.().catch(() => {});
      }
      sound.sun();
    });

    this.playBtn?.addEventListener("click", () => this.toggleMusic());
    this.root.querySelector<HTMLButtonElement>("#mm-next")?.addEventListener("click", () => {
      music.setMuted(false);
      music.nextBuiltin();
      if (!music.isPlaying) music.play();
      this.refreshPlayLabel();
      this.toast(`Играет: ${music.getCurrentTrackTitle()}`);
    });
    this.root.querySelector<HTMLInputElement>("#mm-vol")?.addEventListener("input", (e) => {
      music.setVolume(Number((e.target as HTMLInputElement).value) / 100);
    });
    this.root.querySelector<HTMLInputElement>("#mm-file")?.addEventListener("change", (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        music.loadUserFile(file).then(() => {
          this.refreshPlayLabel();
          this.toast("Своя песня загружена и играет! 🎶");
        });
      }
    });

    window.addEventListener("mousemove", (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
    this.resize();
    window.addEventListener("resize", () => this.resize());
    this.spawnSnow();
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);

    music.init().then(() => {
      const kick = () => {
        if (!music.isPlaying && !music.muted) {
          music.play();
          this.refreshPlayLabel();
        }
        window.removeEventListener("pointerdown", kick);
        window.removeEventListener("keydown", kick);
      };
      window.addEventListener("pointerdown", kick);
      window.addEventListener("keydown", kick);
      this.refreshPlayLabel();
    });

    this.render();
  }

  private refreshPlayLabel(): void {
    const prog = loadProgress();
    const lbl = this.root.querySelector(".play-label");
    if (lbl) {
      lbl.textContent =
        prog.unlocked > 1 ? `Продолжить (Уровень ${Math.min(40, prog.unlocked)})` : "Играть (Уровень 1)";
    }
    const chk = this.root.querySelector<HTMLInputElement>("#mm-allopen");
    if (chk) chk.checked = prog.allOpen;
    if (this.titleEl) this.titleEl.textContent = music.title;
    if (this.playBtn) this.playBtn.textContent = music.isPlaying && !music.muted ? "⏸" : "▶";
  }

  private toggleMusic(): void {
    if (!music.isPlaying || music.muted) {
      music.setMuted(false);
      music.play();
    } else {
      music.setMuted(true);
      music.pause();
    }
    this.refreshPlayLabel();
  }

  private act(action: string): void {
    sound.resume();
    if (action === "play") {
      const prog = loadProgress();
      const target = prog.allOpen ? 1 : Math.min(40, Math.max(1, prog.unlocked));
      this.onStart(target);
    } else if (action === "map") {
      this.screen = "map";
      this.render();
    } else if (action === "alma") {
      this.screen = "alma";
      this.render();
    } else if (action === "survival") {
      this.onStart(41, "pool");
    }
  }

  private toast(msg: string): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = msg;
    this.toastEl.classList.add("show");
    this.toastT = 1.6;
  }

  private render(): void {
    this.refreshPlayLabel();
    const panel = this.root.querySelector<HTMLDivElement>(".panel")!;
    const ui = this.root.querySelector<HTMLDivElement>(".ui")!;
    const inPanel = this.screen !== "home";
    panel.style.display = inPanel ? "block" : "none";
    ui.style.display = inPanel ? "none" : "flex";
    if (!inPanel) {
      panel.innerHTML = "";
      return;
    }

    const prog = loadProgress();
    if (this.screen === "map") {
      const locs: LocationId[] = ["yard", "night", "pool", "roof"];
      let html = `<div class="top"><h2>Карта уровней</h2><button class="btn small" data-back="1">← В меню</button>
        <label class="toggle" style="margin-left:auto"><input type="checkbox" id="mm-allopen2" ${prog.allOpen ? "checked" : ""}/> Режим осмотра (все 40 открыты)</label></div>`;
      html += `<div class="tabs">${locs
        .map((id) => `<button class="tab ${id === this.mapLoc ? "active" : ""}" data-tab="${id}">${LOCATIONS[id].name}</button>`)
        .join("")}
        <button class="tab" style="margin-left:auto;border-color:#69f0ae;color:#a5f3c4" data-surv="${this.mapLoc}">∞ Выживание: ${LOCATIONS[this.mapLoc].name}</button>
      </div><div class="lvls">`;

      for (const lv of LEVELS.filter((l) => l.loc === this.mapLoc)) {
        const open = isLevelUnlocked(prog, lv.id);
        const done = prog.completed.includes(lv.id);
        const rew = lv.reward.map((r) => PLANTS[r]?.name ?? r).join(", ");
        html += `<button class="lv ${open ? "" : "locked"} ${done ? "done" : ""}" data-lvl="${lv.id}">
          <span class="badge">${done ? "✅" : open ? "" : "🔒"}${lv.conveyor ? "⚙" : ""}${lv.minigame && !lv.conveyor ? "★" : ""}</span>
          <div class="n">Уровень ${lv.id}. ${lv.title}</div>
          ${rew ? `<div class="r">Награда: ${rew}</div>` : ""}
          ${lv.minigame === "bowling" ? '<div class="t">Мини-игра: боулинг Орехами</div>' : ""}
          ${lv.minigame === "whack" ? '<div class="t">Мини-игра: удар по зомби</div>' : ""}
          ${lv.minigame === "artillery" ? '<div class="t">Мини-игра: бомбардировка катапультами</div>' : ""}
        </button>`;
      }
      html += "</div>";
      panel.innerHTML = html;
      panel.querySelector<HTMLInputElement>("#mm-allopen2")?.addEventListener("change", (e) => {
        const next = loadProgress();
        next.allOpen = (e.target as HTMLInputElement).checked;
        saveProgress(next);
        this.render();
      });
      return;
    }

    if (this.screen === "alma") {
      let html = `<div class="top"><h2>Альманах</h2><button class="btn small" data-back="1">← В меню</button></div>
        <div class="tabs"><button class="tab ${this.almaTab === "plants" ? "active" : ""}" data-atab="plants">🌱 Тянки и Чёрный Пёс (${Object.keys(PLANTS).length})</button>
        <button class="tab ${this.almaTab === "zombies" ? "active" : ""}" data-atab="zombies">🧟 BOSS-зомби (${Object.keys(ZOMBIES).length})</button></div><div class="alma">`;

      if (this.almaTab === "plants") {
        for (const [id, def] of Object.entries(PLANTS)) {
          html += `<div class="card"><img src="${getUnitSpriteUrl(id)}" alt="${id}" loading="lazy" />
            <div><div class="nm">${def.name}</div><div class="ds">${PLANT_ALMANAC[id] ?? ""}</div>
            <div class="st">☀ ${def.cost} · ⏱ ${def.cd} с · ❤ ${def.hp}${def.dmg ? ` · ⚔ ${def.dmg}` : ""}${def.mushroom ? " · спит днём" : ""}${def.water ? " · водная" : ""}${def.upgradeOf ? " · апгрейд" : ""}</div></div></div>`;
        }
      } else {
        for (const [id, def] of Object.entries(ZOMBIES)) {
          html += `<div class="card"><img src="${getUnitSpriteUrl(id)}" alt="${id}" loading="lazy" />
            <div><div class="nm">${def.name}</div><div class="ds">${ZOMBIE_ALMANAC[id] ?? ""}</div>
            <div class="st">❤ ${def.hp}${def.armor ? ` · 🛡 ${def.armor}` : ""} · 🚶 ${def.speed}${def.shield ? " · блокирует выстрелы" : ""}${def.metal ? " · металл" : ""}${def.smash ? " · расплющивает" : ""}</div></div></div>`;
        }
      }
      html += "</div>";
      panel.innerHTML = html;
    }
  }

  private resize(): void {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  private spawnSnow(): void {
    this.snow = [];
    const w = window.innerWidth;
    const h = window.innerHeight;
    const n = w < 800 ? 70 : 150;
    for (let i = 0; i < n; i++) {
      this.snow.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1 + Math.random() * 3,
        vy: 25 + Math.random() * 55,
        vx: -10 + Math.random() * 20,
        ph: Math.random() * 6,
      });
    }
  }

  private burstConfetti(x: number, y: number, count: number, mainColor: string): void {
    const palette = [mainColor, "#ffd54f", "#ffffff", "#69f0ae", "#40c4ff", "#ff8a80"];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 320;
      this.conf.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 120,
        life: 0.8 + Math.random() * 0.7,
        color: palette[i % palette.length],
        size: 3 + Math.random() * 5,
        rot: Math.random() * 6,
      });
    }
  }

  private loop(now: number): void {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    if (this.visible) {
      music.tick(dt);
      this.drawScene(dt);
      if (this.toastT > 0) {
        this.toastT -= dt;
        if (this.toastT <= 0) this.toastEl?.classList.remove("show");
      }
      this.updateMusicUi();
    }
    this.raf = requestAnimationFrame(this.loop);
  }

  private updateMusicUi(): void {
    if (this.titleEl && this.titleEl.textContent !== music.title) this.titleEl.textContent = music.title;
    if (this.playBtn) {
      const lbl = music.isPlaying && !music.muted ? "⏸" : "▶";
      if (this.playBtn.textContent !== lbl) this.playBtn.textContent = lbl;
    }
    const playingAudible = music.isPlaying && !music.muted;
    const eq = music.bars(14);
    for (let i = 0; i < this.eqBars.length; i++) {
      this.eqBars[i].style.height = (4 + (eq[i] ?? 0) * 26).toFixed(1) + "px";
    }
    const gb = music.bars(this.garlandBulbs.length);
    for (let i = 0; i < this.garlandBulbs.length; i++) {
      const op = 0.35 + (gb[i] ?? 0) * 0.9 + (playingAudible ? 0.15 * Math.abs(Math.sin(this.last / 260 + i)) : 0);
      this.garlandBulbs[i].style.opacity = Math.min(1, op).toFixed(2);
      this.garlandBulbs[i].style.transform = `scaleY(${(0.8 + Math.min(1, gb[i] ?? 0) * 0.7).toFixed(2)})`;
    }
  }

  private drawScene(dt: number): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    for (const s of this.snow) {
      s.ph += dt;
      s.x += (s.vx + Math.sin(s.ph * 1.7) * 18) * dt;
      s.y += s.vy * dt;
      const dx = s.x - this.mouse.x;
      const dy = s.y - this.mouse.y;
      const dist2 = dx * dx + dy * dy;
      if (dist2 < 140 * 140 && dist2 > 1) {
        const dist = Math.sqrt(dist2);
        const push = (1 - dist / 140) * 180 * dt;
        s.x += (dx / dist) * push;
        s.y += (dy / dist) * push * 0.4;
      }
      if (s.y > h + 6) {
        s.y = -6;
        s.x = Math.random() * w;
      }
      if (s.x < -10) s.x = w + 10;
      if (s.x > w + 10) s.x = -10;
      ctx.fillStyle = `rgba(255,255,255,${0.55 + s.r * 0.12})`;
      ctx.beginPath();
      ctx.arc(s.x + Math.sin(s.ph * 2 + s.r) * 4, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const c of this.conf) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 420 * dt;
      c.vx *= 0.99;
      c.life -= dt;
      c.rot += dt * 8;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, c.life * 2));
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      ctx.restore();
    }
    this.conf = this.conf.filter((c) => c.life > 0 && c.y < h + 30);
    ctx.globalAlpha = 1;

    const tree = this.root.querySelector<HTMLElement>(".tree");
    if (tree && !tree.style.transform.startsWith("scale")) {
      const sway = (this.mouse.x / w - 0.5) * 6;
      tree.style.transform = `rotate(${(sway * 0.3 + Math.sin(this.last / 1400) * 0.6).toFixed(2)}deg)`;
    }
  }

  public show(): void {
    this.visible = true;
    this.screen = "home";
    this.root.style.display = "block";
    this.render();
    music.fadeInMenu();
  }

  public hide(): void {
    this.visible = false;
    this.root.style.display = "none";
    music.fadeOutForGame();
  }

  public destroy(): void {
    cancelAnimationFrame(this.raf);
    this.root.remove();
  }
}
