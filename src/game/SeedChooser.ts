import { PLANTS } from "../config/plants";
import { getUnitSpriteUrl } from "../assets/AssetLoader";
import { sound } from "../audio/SoundManager";
import type { LocationId, WaveDef } from "../config/levels";
import { buildEnemyBrief, type EnemyBriefEntry } from "./EnemyScouting";

/** Последняя подтверждённая колода — для кнопки «Повторить колоду». */
const LAST_DECK_KEY = "avb_last_deck_v1";

function loadLastDeck(): string[] {
  try {
    const raw = localStorage.getItem(LAST_DECK_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveLastDeck(deck: string[]): void {
  try {
    localStorage.setItem(LAST_DECK_KEY, JSON.stringify(deck));
  } catch {
    // localStorage недоступен — не критично
  }
}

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
    hasFog = false,
    cancelLabel = "← В меню"
  ) {
    this.enemyBrief = buildEnemyBrief(enemyWaves);
    this.hasFog = hasFog;
    // Сохранённая колода: только доступные растения, без дублей и лишних слотов
    const lastDeck = [...new Set(loadLastDeck().filter((id) => unlocked.includes(id) && PLANTS[id]))].slice(0, maxSlots);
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

    // Тактические предупреждения по ТЗ §10.1 (пересчитываются на каждое изменение колоды)
    const buildWarnings = (sel: string[]): string[] => {
      const out: string[] = [];
      const chosen = sel.map((id) => PLANTS[id]).filter(Boolean);
      const hasSun = chosen.some((p) => p.kind === "sun" || p.kind === "marigold");
      if (!hasSun) out.push("Нет источника солнца — добавь Подсолнух-тян или Солнцегриб-тян.");
      if (loc === "pool" && !sel.includes("lily_pad")) out.push("Бассейн: на воду сажают только через Кувшинку.");
      if (loc === "roof" && !sel.includes("flower_pot")) out.push("Крыша: без Цветочного Горшка растение не поставить.");
      if (loc === "roof" && !chosen.some((p) => p.kind === "lobbed")) {
        out.push("Крыша: прямые стрелки бьются в конёк — бери Катапульты (Капуста / Кукуруза / Арбуз).");
      }
      const day = loc !== "night";
      if (day && chosen.some((p) => p.mushroom) && !sel.includes("coffee_bean")) {
        out.push("Грибы днём спят — нужен Кофе-Боб-тян.");
      }
      for (const p of chosen) {
        if (!p.upgradeOf) continue;
        const baseId = p.upgradeOf;
        const hasBase =
          sel.some((id) => id !== p.id && (id === baseId || PLANTS[id]?.upgradeOf === baseId)) ||
          (p.id === "cattail" && sel.includes("lily_pad"));
        if (!hasBase) out.push(`${p.name} — апгрейд: сначала нужна база (${PLANTS[baseId]?.name ?? baseId}).`);
      }
      if (hasFog && !sel.includes("plantern") && !sel.includes("blover")) {
        out.push("Туман: Фонарь-тян или Клевер-тян разгонят метель.");
      }
      return out;
    };

    const render = () => {
      const hint =
        loc === "pool"
          ? "Вода! Не забудь Кувшинку (и Кошкохвоста, если открыт)."
          : loc === "night"
            ? "Ночь! Солнце не падает с неба — бери Грибы-тянки и Солнцегриба!"
            : loc === "roof"
              ? "Крыша! Нужен Цветочный Горшок и Катапульты (Капуста/Кукуруза/Арбуз)."
              : "День во дворе! Возьми Подсолнух-тян, Чёрного Пса и стрелков.";
      const warnings = buildWarnings(selected);

      this.el.innerHTML = `
        <div class="sc-modal" data-enemies="${this.enemyBrief.map((e) => e.id).join(",")}" data-fog="${this.hasFog ? "1" : "0"}">
          <div class="sc-head">
            <div>
              <h2>Выбор карточек: ${levelTitle}</h2>
              <div class="sc-sub">${hint} Выбрано: <b>${selected.length}/${maxSlots}</b></div>
            </div>
            <button class="sc-btn sc-back" data-sc-cancel="1">${cancelLabel}</button>
          </div>
          <div class="sc-body">
            <div class="sc-deck">
              <div class="sc-col-title">Колода</div>
              <div class="sc-deck-slots">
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
                      <div class="sc-cost">${def.cost}</div>
                    </button>`;
                })
                .join("")}
            </div>
            <aside class="sc-scout">
              <div class="sc-scout-title">Разведка уровня</div>
              ${
                this.enemyBrief.length
                  ? `<div class="sc-enemies">${this.enemyBrief
                      .map(
                        (e) => `
                    <div class="sc-enemy">
                      <img src="${getUnitSpriteUrl(e.id)}" alt="${e.id}" />
                      <div><b>${e.name}</b><span>${e.tactic}</span></div>
                    </div>`
                      )
                      .join("")}</div>`
                  : `<div class="sc-empty">Тишина… врагов не видно.</div>`
              }
              <div class="sc-scout-title sc-warn-title">Тактика и предупреждения</div>
              <ul class="sc-warnings">
                ${
                  warnings.length
                    ? warnings.map((w) => `<li>${w}</li>`).join("")
                    : `<li class="ok">Колода сбалансирована — можно в бой!</li>`
                }
              </ul>
            </aside>
          </div>
          <div class="sc-foot">
            <button class="sc-btn sc-repeat" data-sc-repeat="1" ${lastDeck.length === 0 ? "disabled" : ""} title="Взять колоду из прошлого боя">Повторить колоду</button>
            <button class="sc-btn sc-auto" data-sc-auto="1">Автовыбор</button>
            <button class="sc-btn sc-go" ${selected.length === 0 ? "disabled" : ""} data-sc-go="1">В БОЙ!</button>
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
        saveLastDeck([...selected]);
        sound.sun();
        this.destroy();
        onConfirm([...selected]);
        return;
      }
      if (t.closest("[data-sc-repeat]") && lastDeck.length > 0) {
        selected.length = 0;
        for (const id of lastDeck) {
          if (unlocked.includes(id) && !selected.includes(id) && selected.length < maxSlots) selected.push(id);
        }
        sound.sun();
        render();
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
