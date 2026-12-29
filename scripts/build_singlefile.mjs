import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { projectRoot as root, loadAssetManifest } from "./asset_manifest.mjs";

const distHtml = path.join(root, "dist-single", "index.html");
const outHtml = path.join(root, "dist-single", "Anime_vs_BOSSES_NewYear.html");
const stagesDir = path.join(root, "public", "assets", "sprites", "stages");
const unitsDir = path.join(root, "public", "assets", "sprites", "units");
const audioDir = path.join(root, "public", "assets", "audio");

/** Бюджет однофайловой сборки (ТЗ §15.2). */
const MAX_HTML_BYTES = 22 * 1024 * 1024;

function optimizeAssets() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "avb-single-"));
  const python = process.env.PYTHON || "python";
  const res = spawnSync(
    python,
    [path.join(root, "scripts", "optimize_single_assets.py"), stagesDir, unitsDir, tmpDir],
    { encoding: "utf8" }
  );
  if (res.status !== 0) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw new Error(`Asset optimizer failed (${python}):\n${res.stderr || res.stdout || res.error}`);
  }
  return tmpDir;
}

if (!fs.existsSync(distHtml)) {
  throw new Error(`Missing ${distHtml} — run "vite build --config vite.single.config.ts" first`);
}

const tmpDir = optimizeAssets();
try {
  const assetsMap = {};
  const stagesOut = path.join(tmpDir, "stages");
  const unitsOut = path.join(tmpDir, "units");

  for (const file of fs.readdirSync(stagesOut)) {
    if (!file.endsWith(".webp")) continue;
    const id = file.replace(/\.webp$/, "");
    assetsMap[id] = `data:image/webp;base64,${fs.readFileSync(path.join(stagesOut, file)).toString("base64")}`;
  }
  for (const file of fs.readdirSync(unitsOut)) {
    if (!file.endsWith(".png")) continue;
    const id = file.replace(/\.png$/, "");
    assetsMap[id] = `data:image/png;base64,${fs.readFileSync(path.join(unitsOut, file)).toString("base64")}`;
  }

  // Каждый ID, который AssetLoader.loadAll() грузит при старте, обязан быть во встроенной карте.
  const manifest = await loadAssetManifest();
  const required = [...manifest.stageIds, ...manifest.unitIds];
  const missing = required.filter((id) => !assetsMap[id]);
  if (missing.length > 0) {
    throw new Error(`Embedded assets missing required ids: ${missing.join(", ")}`);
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

  const rawHtml = fs
    .readFileSync(distHtml, "utf8")
    .replace(/<link[^>]+rel=["'](?:manifest|icon|apple-touch-icon)["'][^>]*>\s*/gi, "");
  const injectTag = `<script>window.__AVB_ASSETS=${JSON.stringify(assetsMap)};${audioData}</script>`;
  const finalHtml = rawHtml.replace("</head>", `${injectTag}</head>`);

  const externalRef = finalHtml.match(/(?:src|href)\s*=\s*["']https?:\/\//i);
  if (externalRef) {
    throw new Error(`External network reference found in single-file build: ${externalRef[0]}`);
  }
  const bytes = Buffer.byteLength(finalHtml, "utf8");
  if (bytes > MAX_HTML_BYTES) {
    throw new Error(
      `Single-file HTML is ${(bytes / 1048576).toFixed(2)} MB, budget is ${(MAX_HTML_BYTES / 1048576).toFixed(0)} MB`
    );
  }

  fs.writeFileSync(outHtml, finalHtml, "utf8");

  const mb = (fs.statSync(outHtml).size / 1048576).toFixed(2);
  const stageIds = Object.keys(assetsMap).filter((id) => manifest.stageIds.includes(id));
  console.log(
    `Built standalone single-file HTML: ${outHtml} (${mb} MB, ${Object.keys(assetsMap).length} embedded sprites/stages; ` +
      `${stageIds.length} WebP stages; ${manifest.unitIds.length} required unit ids ok)`
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
