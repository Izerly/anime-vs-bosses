import { PLANTS } from "../config/plants";
import { getUnitSpriteUrl } from "../assets/AssetLoader";
import { sound } from "../audio/SoundManager";
import type { LocationId, WaveDef } from "../config/levels";
import { buildEnemyBrief, type EnemyBriefEntry } from "./EnemyScouting";

export class SeedChooserOverlay {
  private el: HTMLDivElement;
  private readonly enemyBrief: EnemyBriefEntry[];
  private readonly hasFog: boolean;

  constructor(
    unlocked: string[],
    loc: LocationId,
    levelTitle: string,
    maxSlots: number,
    onConfirm: (chosen: string[]) => void,
    onCancel: () => void,
    enemyWaves: readonly WaveDef[] = [],
    hasFog = false
  ) {
    this.enemyBrief = buildEnemyBrief(enemyWaves);
    this.hasFog = hasFog;
    this.el = document.createElement("div");
    this.el.className = "sc-backdrop";

    // Pre-select smart defaults for the location
    const selected: string[] = [];
    const pushIfUnlocked = (id: string) => {
      if (unlocked.includes(id) && !selected.includes(id) && selected.length < maxSlots) {
        selected.push(id);
      }
    };
    pushIfUnlocked(loc === "night" ? "sun_shroom" : "sunflower");
    if (loc === "pool") pushIfUnlocked("lily_pad");
    if (loc === "roof") pushIfUnlocked("flower_pot");
    if (loc === "night") {
      pushIfUnlocked("puff_shroom");
      pushIfUnlocked("fume_shroom");
      pushIfUnlocked("grave_buster");
    }
    pushIfUnlocked("peashooter");
    pushIfUnlocked("snow_pea");
    pushIfUnlocked("wall_nut");
    pushIfUnlocked("meme_dog");
    pushIfUnlocked("cherry_bomb");
    for (const id of [...unlocked].reverse()) {
      pushIfUnlocked(id);
    }

    const render = () => {
      const hint =
        loc === "pool"
          ? "Вода! Не забудь Кувшинку (и Кошкохвоста, если открыт)."
          : loc === "night"
            ? "Ночь! Солнце не падает с неба — бери Грибы-тянки и Солнцегриба!"
            : loc === "roof"
              ? "Крыша! Нужен Цветочный Горшок и Катапульты (Капуста/Кукуруза/Арбуз)."
              : "День во дворе! Возьми Подсолнух-тян, Чёрного Пса и стрелков.";

      this.el.innerHTML = `
        <div class="sc-modal" data-enemies="${this.enemyBrief.map((e) => e.id).join(",")}" data-fog="${this.hasFog ? "1" : "0"}">
          <div class="sc-head">
            <div>
              <h2>Выбор карточек: ${levelTitle}</h2>
              <div class="sc-sub">${hint} Выбрано: <b>${selected.length}/${maxSlots}</b></div>
            </div>
            <button class="sc-btn sc-back" data-sc-cancel="1">← В меню</button>
          </div>
          <div class="sc-deck">
            ${selected
              .map(
                (id) => `
              <button class="sc-slot active" data-sc-remove="${id}" title="Убрать ${PLANTS[id].name}">
                <img src="${getUnitSpriteUrl(id)}" alt="${id}" />
                <span>${PLANTS[id].cost}</span>
              </button>`
              )
              .join("")}
            ${Array.from({ length: Math.max(0, maxSlots - selected.length) })
              .map(() => `<div class="sc-slot empty">+</div>`)
              .join("")}
          </div>
          <div class="sc-grid">
            ${unlocked
              .map((id) => {
                const def = PLANTS[id];
                const isSel = selected.includes(id);
                return `
                  <button class="sc-card ${isSel ? "picked" : ""}" data-sc-toggle="${id}">
                    <img src="${getUnitSpriteUrl(id)}" alt="${id}" />
                    <div class="sc-name">${def.name}</div>
                    <div class="sc-cost">☀ ${def.cost}</div>
                  </button>`;
              })
              .join("")}
          </div>
          <div class="sc-foot">
            <button class="sc-btn sc-auto" data-sc-auto="1">🎲 Автовыбор</button>
            <button class="sc-btn sc-go" ${selected.length === 0 ? "disabled" : ""} data-sc-go="1">▶ В БОЙ!</button>
          </div>
        </div>
      `;
    };

    this.el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("[data-sc-cancel]")) {
        sound.plant();
        this.destroy();
        onCancel();
        return;
      }
      if (t.closest("[data-sc-go]") && selected.length > 0) {
        sound.sun();
        this.destroy();
        onConfirm([...selected]);
        return;
      }
      if (t.closest("[data-sc-auto]")) {
        selected.length = 0;
        pushIfUnlocked(loc === "night" ? "sun_shroom" : "sunflower");
        if (loc === "pool") pushIfUnlocked("lily_pad");
        if (loc === "roof") pushIfUnlocked("flower_pot");
        for (const id of [...unlocked].sort(() => Math.random() - 0.5)) {
          pushIfUnlocked(id);
        }
        sound.sun();
        render();
        return;
      }
      const rem = t.closest<HTMLElement>("[data-sc-remove]");
      if (rem) {
        const id = rem.dataset.scRemove!;
        const idx = selected.indexOf(id);
        if (idx >= 0) selected.splice(idx, 1);
        sound.plant();
        render();
        return;
      }
      const tog = t.closest<HTMLElement>("[data-sc-toggle]");
      if (tog) {
        const id = tog.dataset.scToggle!;
        const idx = selected.indexOf(id);
        if (idx >= 0) {
          selected.splice(idx, 1);
          sound.plant();
        } else if (selected.length < maxSlots) {
          selected.push(id);
          sound.sun();
        }
        render();
      }
    });

    render();
    document.body.appendChild(this.el);
  }

  public destroy(): void {
    this.el.remove();
  }

  /** Сводка врагов уровня (используется панелью разведки на этапе 3). */
  public getEnemyBrief(): readonly EnemyBriefEntry[] {
    return this.enemyBrief;
  }
}
