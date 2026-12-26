import fs from "node:fs";
import path from "node:path";

const root = "C:\\Users\\pport\\.gemini\\antigravity\\scratch\\anime-vs-bosses";
const distHtml = path.join(root, "dist-single", "index.html");
const outHtml = path.join(root, "dist-single", "Anime_vs_BOSSES_NewYear.html");

const stagesDir = path.join(root, "public", "assets", "sprites", "stages");
const unitsDir = path.join(root, "public", "assets", "sprites", "units");
const audioDir = path.join(root, "public", "assets", "audio");

const assetsMap = {};
for (const file of fs.readdirSync(stagesDir)) {
  if (!file.endsWith(".png")) continue;
  const id = file.replace(/\.png$/, "");
  const b64 = fs.readFileSync(path.join(stagesDir, file)).toString("base64");
  assetsMap[id] = `data:image/png;base64,${b64}`;
}
for (const file of fs.readdirSync(unitsDir)) {
  if (!file.endsWith(".png")) continue;
  const id = file.replace(/\.png$/, "");
  const b64 = fs.readFileSync(path.join(unitsDir, file)).toString("base64");
  assetsMap[id] = `data:image/png;base64,${b64}`;
}

let audioData = "";
for (const ext of ["mp3", "ogg", "wav"]) {
  const p = path.join(audioDir, `menu_theme.${ext}`);
  if (fs.existsSync(p)) {
    const b64 = fs.readFileSync(p).toString("base64");
    audioData = `window.__AVB_AUDIO=${JSON.stringify(`data:audio/${ext};base64,${b64}`)};`;
    break;
  }
}

const rawHtml = fs.readFileSync(distHtml, "utf8");
const injectTag = `<script>window.__AVB_ASSETS=${JSON.stringify(assetsMap)};${audioData}</script>`;
const finalHtml = rawHtml.replace("</head>", `${injectTag}</head>`);
fs.writeFileSync(outHtml, finalHtml, "utf8");

const mb = (fs.statSync(outHtml).size / (1024 * 1024)).toFixed(2);
console.log(`Built standalone single-file HTML: ${outHtml} (${mb} MB, ${Object.keys(assetsMap).length} embedded sprites/stages)`);
