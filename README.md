# Anime vs. BOSSES: New Year Edition

Некоммерческая фанатская игра в стиле **Plants vs. Zombies** с новогодней стилистикой, 4 локациями, 40 уровнями, режимом Выживания, Альманахом и интерактивным меню со своей музыкой.

## Быстрый запуск

### Вариант 1 — Одной кнопкой (готовый файл)
Открой `dist-single/Anime_vs_BOSSES_NewYear.html` двойным кликом в Chrome / Edge / Firefox.

### Вариант 2 — Режим разработки (Vite)
```powershell
npm install
npm run dev
```
Открой `http://localhost:5173/` в браузере.

## Как вставить свою песню в меню
1. **Прямо в игре:** нажми кнопку `🎵 Выбрать свою песню в меню` в главном меню — файл сохранится в браузере (`IndexedDB`).
2. **На уровне проекта:** положи файл `public/assets/audio/menu_theme.mp3` (или `.ogg` / `.wav`) и перезапусти `npm run dev` (или пересобери одним файлом через `npm run build:single`).

## Команды проверки и сборки
* `node scripts/verify_assets.mjs` — проверка всех спрайтов и фонов
* `node scripts/test_logic.mjs` — проверка координат сетки, косилок и 40 уровней
* `npm run build` — сборка обычного проекта в `dist/`
* `npm run build:single` — сборка автономного одного файла `dist-single/Anime_vs_BOSSES_NewYear.html`
