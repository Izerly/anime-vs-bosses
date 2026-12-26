const DB_NAME = "avb_music";
const STORE_NAME = "files";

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
  public title = "Новогодняя мелодия (встроенная)";
  public isPlaying = false;
  public volume = 0.6;
  private usingFallback = true;
  private fallbackTimer = 0;
  private fallbackStep = 0;
  private fadeTarget = 0.6;
  private fade = 0.6;
  private data: Uint8Array<ArrayBuffer> | null = null;

  private ensure(): AudioContext {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  public async init(): Promise<void> {
    this.ensure();
    const embeddedAudio = (window as unknown as { __AVB_AUDIO?: string }).__AVB_AUDIO;
    if (embeddedAudio) {
      await this.setTrackUrl(embeddedAudio, "menu_theme.mp3");
      return;
    }
    const saved = await loadSavedTrack("menu_theme");
    if (saved) {
      this.setTrack(saved.data, `${saved.name} (сохранена)`);
      return;
    }
    if (location.protocol === "file:") {
      this.useFallback();
      return;
    }
    for (const ext of ["mp3", "ogg", "wav"]) {
      const url = `./assets/audio/menu_theme.${ext}`;
      try {
        const res = await fetch(url, { method: "HEAD" });
        const ct = res.headers.get("content-type") || "";
        if (res.ok && !ct.includes("text/html")) {
          await this.setTrackUrl(url, `menu_theme.${ext}`);
          return;
        }
      } catch {
        // ignore missing local track
      }
    }
    this.useFallback();
  }

  private async setTrackUrl(url: string, label: string): Promise<void> {
    const audio = new Audio();
    audio.src = url;
    audio.loop = true;
    audio.crossOrigin = "anonymous";
    audio.preload = "auto";
    try {
      await new Promise<void>((resolve, reject) => {
        audio.oncanplaythrough = () => resolve();
        audio.onerror = () => reject(new Error("audio load failed"));
        audio.load();
      });
    } catch {
      this.useFallback();
      return;
    }
    this.attachAudio(audio, label);
  }

  private setTrack(blob: Blob, label: string): void {
    const audio = new Audio();
    audio.src = URL.createObjectURL(blob);
    audio.loop = true;
    audio.preload = "auto";
    audio.onerror = () => this.useFallback();
    this.attachAudio(audio, label);
  }

  private attachAudio(audio: HTMLAudioElement, label: string): void {
    this.stopFallback();
    if (this.srcNode) {
      try {
        this.srcNode.disconnect();
      } catch {
        // ignore
      }
    }
    this.audio = audio;
    const ctx = this.ensure();
    this.srcNode = ctx.createMediaElementSource(audio);
    if (this.master) this.srcNode.connect(this.master);
    this.title = `${label} — своя песня`;
    this.usingFallback = false;
    if (this.isPlaying) {
      audio.play().catch(() => {});
    }
  }

  private useFallback(): void {
    this.usingFallback = true;
    this.title = "«Снежинка-ёлочка» (встроенная мелодия)";
    if (this.audio) {
      this.audio.pause();
      this.audio = null;
    }
  }

  private startFallback(): void {
    if (this.fallbackTimer) return;
    const notes = [
      523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 440,
      523.25, 659.25, 783.99, 880, 783.99, 659.25, 587.33, 523.25,
    ];
    const bass = [130.81, 130.81, 174.61, 196, 174.61, 130.81, 110, 130.81];
    this.fallbackStep = 0;
    const step = () => {
      if (!this.ctx || !this.master) return;
      const t = this.ctx.currentTime;
      const idx = this.fallbackStep % notes.length;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = notes[idx];
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.24, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.34);

      if (idx % 4 === 0) {
        const b = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        b.type = "sine";
        b.frequency.value = bass[Math.floor(this.fallbackStep / 4) % bass.length];
        bg.gain.setValueAtTime(0.0001, t);
        bg.gain.exponentialRampToValueAtTime(0.28, t + 0.03);
        bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
        b.connect(bg);
        bg.connect(this.master);
        b.start(t);
        b.stop(t + 0.75);
      }
      this.fallbackStep++;
    };
    step();
    this.fallbackTimer = window.setInterval(() => {
      if (this.isPlaying && this.usingFallback) step();
    }, 360);
  }

  private stopFallback(): void {
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = 0;
    }
  }

  public play(): void {
    this.ensure().resume().catch(() => {});
    this.isPlaying = true;
    this.fadeTarget = this.volume;
    if (!this.usingFallback && this.audio) {
      this.audio.play().catch(() => {});
    }
    if (this.usingFallback) this.startFallback();
  }

  public pause(): void {
    this.isPlaying = false;
    this.fadeTarget = 0;
    if (this.audio) this.audio.pause();
  }

  public fadeOutForGame(): void {
    this.fadeTarget = 0;
    if (this.audio) {
      const a = this.audio;
      setTimeout(() => {
        if (this.fadeTarget === 0) a.pause();
      }, 500);
    } else {
      this.stopFallback();
    }
  }

  public fadeInMenu(): void {
    if (!this.isPlaying) return;
    this.fadeTarget = this.volume;
    if (!this.usingFallback && this.audio) {
      this.audio.play().catch(() => {});
    } else {
      this.startFallback();
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.isPlaying) this.fadeTarget = this.volume;
  }

  public async loadUserFile(file: File): Promise<void> {
    await saveTrack("menu_theme", { name: file.name, data: file });
    this.setTrack(file, file.name);
    this.fadeTarget = this.volume;
    this.play();
  }

  public tick(dt: number): void {
    if (!this.master || !this.ctx) return;
    this.fade += (this.fadeTarget - this.fade) * Math.min(1, dt * 3);
    this.master.gain.value = this.fade;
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
