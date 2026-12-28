export class SoundManager {
  /** Минимальный интервал между одинаковыми частыми звуками, мс (ТЗ §10.4: 50–80 мс). */
  public static readonly MIN_GAP_MS = 60;
  private static readonly MASTER_VOLUME = 0.45;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly lastAt = new Map<string, number>();
  public muted = false;

  /** Лимитер частых однотипных звуков: true, если с прошлого такого звука прошло ≥ minGapMs. */
  public throttle(key: string, minGapMs: number = SoundManager.MIN_GAP_MS): boolean {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const prev = this.lastAt.get(key);
    if (prev !== undefined && now - prev < minGapMs) return false;
    this.lastAt.set(key, now);
    return true;
  }

  /** Плавное появление звука при входе в уровень (ТЗ §10.4). */
  public fadeInLevel(sec = 0.3): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const g = this.master.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.0001, g.value), t);
    g.linearRampToValueAtTime(SoundManager.MASTER_VOLUME, t + sec);
  }

  /** Плавное затухание при выходе из уровня и возврат громкости для меню (ТЗ §10.4). */
  public fadeOutLevel(sec = 0.25): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const g = this.master.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.0001, g.value), t);
    g.linearRampToValueAtTime(0.0001, t + sec);
    g.setValueAtTime(0.0001, t + sec + 0.15);
    g.linearRampToValueAtTime(SoundManager.MASTER_VOLUME, t + sec + 0.45);
  }

  private ensure(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = SoundManager.MASTER_VOLUME;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public resume(): void {
    this.ensure();
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType = "sine",
    vol = 0.3,
    endFreq?: number,
    delay = 0
  ): void {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol = 0.3, filterFreq = 2000, delay = 0): void {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t);
  }

  public shoot(): void {
    if (!this.throttle("shoot")) return;
    this.tone(520, 0.08, "square", 0.12, 260);
  }
  public snow(): void {
    if (!this.throttle("snow")) return;
    this.tone(880, 0.12, "triangle", 0.12, 440);
  }
  public sun(): void {
    this.tone(660, 0.12, "sine", 0.2, 990);
    this.tone(990, 0.16, "sine", 0.15, 1320, 0.08);
  }
  public plant(): void {
    this.noise(0.12, 0.2, 700);
    this.tone(220, 0.1, "sine", 0.15, 330);
  }
  public plantWater(): void {
    this.tone(310, 0.15, "sine", 0.18, 590);
    this.noise(0.14, 0.18, 1200, 0.02);
  }
  public explosion(): void {
    this.noise(0.55, 0.6, 180);
    this.tone(90, 0.5, "sawtooth", 0.35, 30);
  }
  public chomp(alt = false): void {
    if (!this.throttle(alt ? "chomp:alt" : "chomp")) return;
    this.tone(alt ? 165 : 195, 0.11, "square", 0.28, 65);
    this.noise(0.14, 0.34, alt ? 820 : 980, 0.06);
  }
  public limbDrop(): void {
    if (!this.throttle("limbDrop")) return;
    this.tone(125, 0.14, "sine", 0.22, 48);
    this.noise(0.08, 0.18, 420, 0.02);
  }
  public clang(): void {
    if (!this.throttle("clang")) return;
    this.tone(640, 0.18, "triangle", 0.22, 420);
    this.tone(980, 0.15, "sine", 0.14, 720, 0.02);
  }
  public bark(): void {
    if (!this.throttle("bark")) return;
    this.tone(330, 0.09, "square", 0.28, 160);
    this.tone(380, 0.09, "square", 0.28, 180, 0.12);
  }
  public freeze(): void {
    this.tone(1400, 0.5, "sine", 0.18, 300);
    this.noise(0.4, 0.15, 5000);
  }
  public butter(): void {
    this.tone(140, 0.18, "sine", 0.3, 80);
  }
  public waveSiren(): void {
    this.tone(300, 0.5, "sawtooth", 0.18, 520);
    this.tone(520, 0.5, "sawtooth", 0.16, 300, 0.5);
  }
  public mower(): void {
    this.noise(0.8, 0.4, 300);
    this.tone(70, 0.7, "sawtooth", 0.25, 110);
  }
  public win(): void {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, "triangle", 0.25, undefined, i * 0.14));
  }
  public lose(): void {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.3, "sawtooth", 0.2, undefined, i * 0.18));
  }
  public headshake(): void {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const dur = 0.9;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(105, t);
    osc.frequency.linearRampToValueAtTime(82, t + dur);

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 16;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 42;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.35, t + 0.03);
    env.gain.setValueAtTime(0.35, t + dur - 0.15);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 700;

    osc.connect(lp);
    lp.connect(env);
    env.connect(this.master);

    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur);
    lfo.stop(t + dur);

    this.tone(150, 0.12, "square", 0.25, 60, 0.1);
    this.tone(130, 0.12, "square", 0.25, 55, 0.28);
    this.noise(0.1, 0.3, 500, 0.46);
  }
  public sushki(): void {
    if (!this.throttle("sushki")) return;
    this.noise(0.08, 0.3, 3500);
  }
  /** Приглушённый шаг зомби (Этап 5.2). */
  public zombieStep(heavy = false): void {
    if (!this.throttle(heavy ? "zombieStep:heavy" : "zombieStep")) return;
    this.tone(heavy ? 58 : 74, heavy ? 0.09 : 0.05, "sine", heavy ? 0.12 : 0.05, 42);
    if (heavy) this.noise(0.06, 0.08, 220);
  }
  public juice(): void {
    this.tone(220, 0.25, "sine", 0.2, 420);
    this.noise(0.2, 0.15, 1200, 0.05);
  }
  public cola(): void {
    this.noise(0.45, 0.35, 6000);
    this.tone(1800, 0.06, "square", 0.15, 900);
  }
  // --- Звуки этапа 6.2 (ТЗ §10.4), все под лимитером частых повторов ---
  /** Шлепок горошины/капусты по зомби. */
  public peaHit(): void {
    if (this.muted || !this.throttle("peaHit")) return;
    this.tone(310, 0.07, "square", 0.14, 140);
    this.noise(0.06, 0.16, 1500);
  }
  /** Удар по броне: metal = true — звонкий лязг (кастрюля, поднос), false — хруст сушек. */
  public armorHit(metal: boolean): void {
    if (this.muted || !this.throttle(metal ? "armorHit:metal" : "armorHit:soft")) return;
    if (metal) {
      this.tone(1240, 0.09, "triangle", 0.16, 880);
      this.tone(1810, 0.07, "sine", 0.1, 1380, 0.012);
      this.noise(0.05, 0.12, 4200);
    } else {
      this.tone(170, 0.08, "square", 0.14, 90);
      this.noise(0.07, 0.22, 1700);
    }
  }
  /** Свист-бросок катапульты. */
  public lob(): void {
    if (this.muted || !this.throttle("lob")) return;
    this.noise(0.13, 0.14, 750);
    this.tone(190, 0.15, "sine", 0.14, 430);
  }
  /** Тяжёлый шлепок арбуза/ледяного арбуза. */
  public melonSplat(): void {
    if (this.muted || !this.throttle("melonSplat")) return;
    this.noise(0.2, 0.38, 420);
    this.tone(150, 0.14, "sine", 0.28, 58);
    this.noise(0.08, 0.16, 1600, 0.03);
  }
  /** Удар гиганта по земле: низкий грохот. */
  public gargantuarSmash(): void {
    if (this.muted || !this.throttle("gargantuarSmash", 120)) return;
    this.tone(72, 0.42, "sawtooth", 0.4, 26);
    this.tone(130, 0.22, "square", 0.2, 48);
    this.noise(0.38, 0.5, 150);
  }
  /** Бросок мини-импа гигантом: восходящий свист. */
  public impThrow(): void {
    if (this.muted || !this.throttle("impThrow", 120)) return;
    this.noise(0.26, 0.2, 1300);
    this.tone(300, 0.3, "sawtooth", 0.14, 760);
  }
  /** Магнит вырывает металл: нарастающий гул. */
  public magnetPull(): void {
    if (this.muted || !this.throttle("magnetPull")) return;
    this.tone(210, 0.4, "sawtooth", 0.12, 820);
    this.tone(420, 0.4, "sine", 0.1, 1240, 0.02);
    this.noise(0.3, 0.1, 2400);
  }
  /** Монетка Календулы: короткий двойной звон. */
  public coinCollect(): void {
    if (this.muted || !this.throttle("coinCollect")) return;
    this.tone(988, 0.07, "square", 0.14);
    this.tone(1319, 0.16, "square", 0.14, undefined, 0.07);
  }
  /** Обугливание от Перца: шипящее пламя. */
  public ashBurn(): void {
    if (this.muted || !this.throttle("ashBurn")) return;
    this.noise(0.45, 0.3, 3200);
    this.tone(110, 0.4, "sawtooth", 0.12, 52);
  }
  /** Короткий джингл «НА СТАРТ! → ВНИМАНИЕ! → САЖАЙ!» (0.45 + 0.45 + 0.55 с). */
  public readySetPlant(): void {
    this.tone(523, 0.14, "triangle", 0.22, undefined, 0);
    this.tone(659, 0.14, "triangle", 0.22, undefined, 0.45);
    this.tone(784, 0.16, "triangle", 0.24, undefined, 0.9);
    this.tone(1046, 0.22, "triangle", 0.22, undefined, 1.2);
  }
}

export const sound = new SoundManager();
