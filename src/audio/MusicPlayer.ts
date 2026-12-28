const DB_NAME = "avb_music";
const STORE_NAME = "files";
const MUTED_KEY = "avb_music_muted";

/** Культовые новогодние и зимние мелодии (Public Domain) для полифонического WebAudio-синтезатора. */
interface BuiltinTrack {
  id: string;
  title: string;
  stepMs: number;
  bells: boolean;
  /** [частота Гц или 0 = пауза, длительность шагов] */
  melody: readonly [number, number][];
  /** Басовая линия по шагам (опционально 0 = пауза) */
  bass: readonly number[];
}

const C4 = 261.63, D4 = 293.66, E4 = 329.63, F4 = 349.23, Fs4 = 369.99, G4 = 392.0, Gs4 = 415.3, A4 = 440.0, Bb4 = 466.16, B4 = 493.88;
const C5 = 523.25, Cs5 = 554.37, D5 = 587.33, Ds5 = 622.25, E5 = 659.25, F5 = 698.46, Fs5 = 739.99, G5 = 783.99, Gs5 = 830.61, A5 = 880.0, Bb5 = 932.33, C6 = 1046.5;
const C3 = 130.81, D3 = 146.83, E3 = 164.81, F3 = 174.61, Fs3 = 185.0, G3 = 196.0, A3 = 220.0, Bb3 = 233.08, B3 = 246.94;

export const BUILTIN_TRACKS: readonly BuiltinTrack[] = [
  {
    id: "jingle_bells",
    title: "Jingle Bells (новогодняя)",
    stepMs: 240,
    bells: true,
    melody: [
      [E5, 1], [E5, 1], [E5, 2], [E5, 1], [E5, 1], [E5, 2],
      [E5, 1], [G5, 1], [C5, 1.5], [D5, 0.5], [E5, 3], [0, 1],
      [F5, 1], [F5, 1], [F5, 1.5], [F5, 0.5], [F5, 1], [E5, 1], [E5, 1], [E5, 0.5], [E5, 0.5],
      [E5, 1], [D5, 1], [D5, 1], [E5, 1], [D5, 2], [G5, 2],
      [E5, 1], [E5, 1], [E5, 2], [E5, 1], [E5, 1], [E5, 2],
      [E5, 1], [G5, 1], [C5, 1.5], [D5, 0.5], [E5, 3], [0, 1],
      [F5, 1], [F5, 1], [F5, 1.5], [F5, 0.5], [F5, 1], [E5, 1], [E5, 1], [E5, 0.5], [E5, 0.5],
      [G5, 1], [G5, 1], [F5, 1], [D5, 1], [C5, 3], [0, 1],
    ],
    bass: [C3, C3, G3, C3, F3, C3, G3, G3, C3, C3, G3, C3, F3, C3, G3, C3],
  },
  {
    id: "yolochka",
    title: "В лесу родилась ёлочка",
    stepMs: 260,
    bells: true,
    melody: [
      [C5, 1], [A5, 1], [A5, 1], [G5, 1], [A5, 1], [F5, 1], [C5, 1], [C5, 1],
      [C5, 1], [A5, 1], [A5, 1], [Bb5, 1], [G5, 1], [C6, 2], [0, 1],
      [C6, 1], [D5, 1], [D5, 1], [Bb5, 1], [Bb5, 1], [A5, 1], [G5, 1], [F5, 1],
      [C5, 1], [A5, 1], [A5, 1], [G5, 1], [A5, 1], [F5, 2], [0, 1],
    ],
    bass: [F3, F3, C3, F3, F3, G3, C3, C3, Bb3, Bb3, F3, F3, C3, C3, F3, F3],
  },
  {
    id: "we_wish",
    title: "We Wish You a Merry Christmas",
    stepMs: 250,
    bells: true,
    melody: [
      [D5, 1], [G5, 1], [G5, 0.5], [A5, 0.5], [G5, 0.5], [Fs5, 0.5], [E5, 1], [E5, 1],
      [E5, 1], [A5, 1], [A5, 0.5], [B4 * 2, 0.5], [A5, 0.5], [G5, 0.5], [Fs5, 1], [D5, 1],
      [D5, 1], [B4 * 2, 1], [B4 * 2, 0.5], [C6, 0.5], [B4 * 2, 0.5], [A5, 0.5], [G5, 1], [E5, 1],
      [D5, 0.5], [D5, 0.5], [E5, 1], [A5, 1], [Fs5, 1], [G5, 2.5], [0, 0.5],
    ],
    bass: [G3, G3, E3, A3, D3, B3, E3, A3, D3, G3],
  },
  {
    id: "sugar_plum",
    title: "Танец Феи Драже (Чайковский)",
    stepMs: 230,
    bells: false,
    melody: [
      [0, 1], [G5, 0.5], [E5, 0.5], [G5, 1], [Fs5, 1], [Ds5, 1], [E5, 1],
      [D5, 0.5], [D5, 0.5], [D5, 1], [Cs5, 0.5], [Cs5, 0.5], [Cs5, 1],
      [C5, 0.5], [C5, 0.5], [C5, 1], [B4, 0.5], [E5, 0.5], [C5, 0.5], [E5, 0.5], [B4, 2],
      [0, 1], [G5, 0.5], [E5, 0.5], [G5, 1], [Fs5, 1], [B5_OCT(), 1], [G5, 1],
      [Fs5, 0.5], [E5, 0.5], [D5, 1], [G5, 1], [E5, 2], [0, 1],
    ],
    bass: [E3, B3, E3, B3, G3, C3, Fs3, B3, E3, B3, A3, B3, E3],
  },
  {
    id: "carol_bells",
    title: "Щедрик (Carol of the Bells)",
    stepMs: 210,
    bells: true,
    melody: [
      [B4, 1], [A4, 0.5], [B4, 0.5], [G4, 1], [B4, 1], [A4, 0.5], [B4, 0.5], [G4, 1],
      [B4, 1], [A4, 0.5], [B4, 0.5], [G4, 1], [B4, 1], [A4, 0.5], [B4, 0.5], [G4, 1],
      [D5, 1], [C5, 0.5], [D5, 0.5], [B4, 1], [D5, 1], [C5, 0.5], [D5, 0.5], [B4, 1],
      [E5, 1], [E5, 0.5], [D5, 0.5], [C5, 1], [B4, 1], [A4, 0.5], [B4, 0.5], [G4, 1],
      [B4, 1], [A4, 0.5], [B4, 0.5], [G4, 1], [G4, 2], [0, 1],
    ],
    bass: [E3, D3, C3, B3, E3, D3, C3, B3, G3, F3, E3, B3, E3, B3, E3],
  },
];

function B5_OCT(): number {
  return 987.77;
}

function loadMutedPref(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

function saveMutedPref(v: boolean): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(MUTED_KEY, v ? "1" : "0");
  } catch {
    // ignore
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadSavedTrack(key: string): Promise<{ name: string; data: Blob } | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function saveTrack(key: string, val: { name: string; data: Blob }): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const req = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).put(val, key);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore storage quota errors
  }
}

export class MusicPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private audio: HTMLAudioElement | null = null;
  private srcNode: MediaElementAudioSourceNode | null = null;
  public title = "Новогодняя мелодия";
  public isPlaying = false;
  public muted = loadMutedPref();
  public volume = 0.6;
  public inGame = false;
  public readonly gameGainFactor = 0.28;
  private usingFallback = true;
  private fallbackTimer = 0;
  private noteIdx = 0;
  private beatAccum = 0;
  private loopsOnTrack = 0;
  private trackIndex = Math.floor(Math.random() * BUILTIN_TRACKS.length);
  private fallbackPlayedSinceAudio = 0;
  private embeddedUrl: string | null = null;
  private embeddedLabel = "Трек меню (New Year)";
  private userTrack: { name: string; data: Blob; url: string } | null = null;
  private fadeTarget = 0.6;
  private fade = 0;
  private data: Uint8Array<ArrayBuffer> | null = null;

  private ensure(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.78;
      this.master.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.data = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    }
    return this.ctx;
  }

  private targetGain(): number {
    if (this.muted || !this.isPlaying) return 0;
    return this.inGame ? this.volume * this.gameGainFactor : this.volume;
  }

  private syncFadeTarget(): void {
    this.fadeTarget = this.targetGain();
  }

  public async init(): Promise<void> {
    this.ensure();
    const embeddedAudio = (window as unknown as { __AVB_AUDIO?: string }).__AVB_AUDIO;
    if (embeddedAudio) {
      this.embeddedUrl = embeddedAudio;
      this.embeddedLabel = "Выбранный трек меню";
      await this.setTrackUrl(embeddedAudio, this.embeddedLabel);
      return;
    }
    if (location.protocol !== "file:") {
      for (const ext of ["mp3", "ogg", "wav"]) {
        const url = `./assets/audio/menu_theme.${ext}`;
        try {
          const res = await fetch(url, { method: "HEAD" });
          const ct = res.headers.get("content-type") || "";
          if (res.ok && !ct.includes("text/html")) {
            this.embeddedUrl = url;
            this.embeddedLabel = "Выбранный трек меню";
            await this.setTrackUrl(url, this.embeddedLabel);
            return;
          }
        } catch {
          // ignore missing local track
        }
      }
    }
    const saved = await loadSavedTrack("menu_theme");
    if (saved) {
      this.setTrack(saved.data, `${saved.name} (сохранена)`);
      return;
    }
    this.useFallback(true);
  }

  private detachAudio(): void {
    if (this.audio) {
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio.pause();
      this.audio = null;
    }
    if (this.srcNode) {
      try {
        this.srcNode.disconnect();
      } catch {
        // ignore
      }
      this.srcNode = null;
    }
  }

  private async setTrackUrl(url: string, label: string): Promise<void> {
    this.detachAudio();
    const audio = new Audio();
    if (!url.startsWith("data:") && !url.startsWith("blob:")) {
      audio.crossOrigin = "anonymous";
    }
    audio.src = url;
    audio.loop = false;
    audio.preload = "auto";
    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const ok = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const timer = window.setTimeout(ok, 1200);
        audio.onloadeddata = () => {
          window.clearTimeout(timer);
          ok();
        };
        audio.oncanplaythrough = () => {
          window.clearTimeout(timer);
          ok();
        };
        audio.onerror = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          reject(new Error("audio load failed"));
        };
        audio.load();
      });
    } catch {
      this.useFallback(true);
      return;
    }
    this.attachAudio(audio, label);
  }

  private setTrack(blob: Blob, label: string): void {
    this.detachAudio();
    if (this.userTrack?.url) {
      try {
        URL.revokeObjectURL(this.userTrack.url);
      } catch {
        // ignore
      }
    }
    const url = URL.createObjectURL(blob);
    this.userTrack = { name: label, data: blob, url };
    const audio = new Audio();
    audio.src = url;
    audio.loop = false;
    audio.preload = "auto";
    audio.onerror = () => this.useFallback(true);
    this.attachAudio(audio, label);
  }

  private attachAudio(audio: HTMLAudioElement, label: string): void {
    this.stopFallback();
    if (this.audio && this.audio !== audio) {
      this.audio.onended = null;
      this.audio.pause();
    }
    if (this.srcNode) {
      try {
        this.srcNode.disconnect();
      } catch {
        // ignore
      }
    }
    this.audio = audio;
    audio.loop = false;
    audio.onended = () => {
      this.handleTrackEnded();
    };
    const ctx = this.ensure();
    if (ctx && this.master) {
      try {
        this.srcNode = ctx.createMediaElementSource(audio);
        this.srcNode.connect(this.master);
      } catch {
        this.srcNode = null;
      }
    }
    this.title = label;
    this.usingFallback = false;
    this.fallbackPlayedSinceAudio = 0;
    audio.volume = this.srcNode ? 1 : Math.max(0, Math.min(1, this.fade));
    if (this.isPlaying && !this.muted) {
      audio.play().catch(() => {});
    }
  }

  private useFallback(randomize = false): void {
    this.usingFallback = true;
    if (randomize) {
      this.trackIndex = Math.floor(Math.random() * BUILTIN_TRACKS.length);
    }
    this.noteIdx = 0;
    this.beatAccum = 0;
    this.loopsOnTrack = 0;
    this.title = BUILTIN_TRACKS[this.trackIndex].title;
    this.detachAudio();
  }

  private hasCustomOrEmbeddedAudio(): boolean {
    return Boolean(this.userTrack || this.embeddedUrl);
  }

  private startCustomOrEmbeddedAudio(): void {
    if (this.userTrack) {
      this.setTrack(this.userTrack.data, this.userTrack.name);
      return;
    }
    if (this.embeddedUrl) {
      void this.setTrackUrl(this.embeddedUrl, this.embeddedLabel);
    }
  }

  /** Вызывается при естественном окончании MP3-трека (в меню и в бою): автоматически включает следующую песню. */
  public handleTrackEnded(): void {
    this.fallbackPlayedSinceAudio = 0;
    this.trackIndex = (this.trackIndex + 1) % BUILTIN_TRACKS.length;
    this.useFallback(false);
    if (this.isPlaying && !this.muted) {
      this.ensure()?.resume().catch(() => {});
      this.stopFallback();
      this.startFallback();
    }
  }

  /** Переключить на следующую мелодию (включая встроенный/загруженный трек меню и 5 новогодних). */
  public nextBuiltin(): void {
    if (!this.usingFallback) {
      this.fallbackPlayedSinceAudio = 0;
      this.trackIndex = 0;
      this.useFallback(false);
    } else if (this.hasCustomOrEmbeddedAudio() && this.trackIndex === BUILTIN_TRACKS.length - 1) {
      this.startCustomOrEmbeddedAudio();
      return;
    } else {
      this.trackIndex = (this.trackIndex + 1) % BUILTIN_TRACKS.length;
      this.useFallback(false);
    }
    if (this.isPlaying && !this.muted) {
      this.stopFallback();
      this.startFallback();
    }
  }

  public getCurrentTrackTitle(): string {
    return this.title;
  }

  private startFallback(): void {
    if (this.fallbackTimer || typeof window === "undefined") return;
    const schedule = () => {
      if (!this.isPlaying || !this.usingFallback || this.muted) {
        this.stopFallback();
        return;
      }
      const ctx = this.ctx;
      const master = this.master;
      if (!ctx || !master) return;

      const track = BUILTIN_TRACKS[this.trackIndex];
      const [freq, beats] = track.melody[this.noteIdx];
      const durSec = Math.max(0.08, (beats * track.stepMs) / 1000);
      const t = ctx.currentTime;

      if (freq > 0) {
        // Тёплая челеста / колокольчик: основная волна + мягкая октавная гармоника
        const osc = ctx.createOscillator();
        const over = ctx.createOscillator();
        const g = ctx.createGain();
        const og = ctx.createGain();
        osc.type = track.id === "sugar_plum" ? "sine" : "triangle";
        osc.frequency.setValueAtTime(freq, t);
        over.type = "sine";
        over.frequency.setValueAtTime(freq * 2, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.22, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(durSec * 1.15, 0.55));
        og.gain.setValueAtTime(0.0001, t);
        og.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
        og.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(durSec * 0.75, 0.25));
        osc.connect(g);
        over.connect(og);
        g.connect(master);
        og.connect(master);
        osc.start(t);
        over.start(t);
        osc.stop(t + durSec + 0.12);
        over.stop(t + durSec + 0.08);
      }

      // Мягкий пиццикато-бас на каждые 2 доли
      if (Math.floor(this.beatAccum) % 2 === 0 && track.bass.length > 0) {
        const bf = track.bass[Math.floor(this.beatAccum / 2) % track.bass.length];
        if (bf > 0) {
          const b = ctx.createOscillator();
          const bg = ctx.createGain();
          b.type = "sine";
          b.frequency.setValueAtTime(bf, t);
          bg.gain.setValueAtTime(0.0001, t);
          bg.gain.exponentialRampToValueAtTime(0.24, t + 0.02);
          bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
          b.connect(bg);
          bg.connect(master);
          b.start(t);
          b.stop(t + 0.46);
        }
      }

      // Зимние бубенцы (нежный высокочастотный звон на долях)
      if (track.bells && Math.floor(this.beatAccum * 2) % 4 === 0 && !this.inGame) {
        const chime = ctx.createOscillator();
        const cg = ctx.createGain();
        chime.type = "sine";
        chime.frequency.setValueAtTime(2637, t);
        cg.gain.setValueAtTime(0.0001, t);
        cg.gain.exponentialRampToValueAtTime(0.032, t + 0.005);
        cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
        chime.connect(cg);
        cg.connect(master);
        chime.start(t);
        chime.stop(t + 0.1);
      }

      this.beatAccum += beats;
      this.noteIdx++;
      if (this.noteIdx >= track.melody.length) {
        this.noteIdx = 0;
        this.loopsOnTrack++;
        const totalBeats = track.melody.reduce((acc, [, b]) => acc + b, 0);
        const loopSec = (totalBeats * track.stepMs) / 1000;
        const loopsNeeded = loopSec >= 11 ? 1 : 2;
        if (this.loopsOnTrack >= loopsNeeded) {
          this.advanceAutoFallback();
          if (!this.usingFallback) {
            return;
          }
        }
      }
      this.fallbackTimer = window.setTimeout(schedule, Math.max(80, Math.round(durSec * 1000)));
    };
    schedule();
  }

  /** Автоматический переход к следующей песне после завершения текущей синтезированной мелодии. */
  public advanceAutoFallback(): void {
    this.loopsOnTrack = 0;
    this.noteIdx = 0;
    this.beatAccum = 0;
    this.fallbackPlayedSinceAudio++;
    if (this.hasCustomOrEmbeddedAudio() && this.fallbackPlayedSinceAudio >= BUILTIN_TRACKS.length) {
      this.fallbackPlayedSinceAudio = 0;
      this.startCustomOrEmbeddedAudio();
      return;
    }
    this.trackIndex = (this.trackIndex + 1) % BUILTIN_TRACKS.length;
    this.title = BUILTIN_TRACKS[this.trackIndex].title;
  }

  public needsGestureResume(): boolean {
    if (this.muted) return false;
    if (!this.isPlaying) return true;
    return !this.usingFallback && Boolean(this.audio?.paused);
  }

  private stopFallback(): void {
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = 0;
    }
  }

  public play(): void {
    const ctx = this.ensure();
    ctx?.resume().catch(() => {});
    this.isPlaying = true;
    this.syncFadeTarget();
    if (!this.muted) {
      if (!this.usingFallback && this.audio) {
        this.audio.play().catch(() => {});
      } else {
        this.startFallback();
      }
    }
  }

  public pause(): void {
    this.isPlaying = false;
    this.syncFadeTarget();
    if (this.audio) this.audio.pause();
    this.stopFallback();
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    saveMutedPref(m);
    if (!m && !this.isPlaying) {
      this.isPlaying = true;
    }
    this.syncFadeTarget();
    if (m) {
      if (this.audio) this.audio.pause();
      this.stopFallback();
    } else {
      const ctx = this.ensure();
      ctx?.resume().catch(() => {});
      if (!this.usingFallback && this.audio) {
        this.audio.play().catch(() => {});
      } else {
        this.startFallback();
      }
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** В бою музыка НЕ выключается насовсем, а плавно стихает до комфортного тихого фона. */
  public fadeOutForGame(): void {
    this.inGame = true;
    if (!this.muted && !this.isPlaying) {
      this.isPlaying = true;
    }
    this.syncFadeTarget();
    if (!this.muted && this.isPlaying) {
      const ctx = this.ensure();
      ctx?.resume().catch(() => {});
      if (!this.usingFallback && this.audio) {
        this.audio.play().catch(() => {});
      } else {
        this.startFallback();
      }
    }
  }

  public fadeInMenu(): void {
    this.inGame = false;
    this.syncFadeTarget();
    if (!this.muted && this.isPlaying) {
      this.ensure()?.resume().catch(() => {});
      if (!this.usingFallback && this.audio) {
        this.audio.play().catch(() => {});
      } else {
        this.startFallback();
      }
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.syncFadeTarget();
  }

  public async loadUserFile(file: File): Promise<void> {
    await saveTrack("menu_theme", { name: file.name, data: file });
    this.setTrack(file, file.name);
    this.muted = false;
    saveMutedPref(false);
    this.play();
  }

  public tick(dt: number): void {
    this.fade += (this.fadeTarget - this.fade) * Math.min(1, dt * 3);
    if (this.master && this.ctx) {
      this.master.gain.value = this.fade;
    }
    if (this.audio && !this.usingFallback) {
      this.audio.volume = this.srcNode ? 1 : Math.max(0, Math.min(1, this.fade));
    }
  }

  public bars(count = 12): number[] {
    if (!this.analyser || !this.data) return new Array(count).fill(0);
    this.analyser.getByteFrequencyData(this.data);
    const out: number[] = [];
    const step = Math.max(1, Math.floor(this.data.length / count));
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) sum += this.data[i * step + j] ?? 0;
      out.push(Math.min(1, sum / step / 220));
    }
    return out;
  }
}

export const music = new MusicPlayer();
