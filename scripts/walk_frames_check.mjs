import fs from "node:fs";
import path from "node:path";
import { buildSync } from "esbuild";
import { chromium } from "playwright";
import { projectRoot as root } from "./asset_manifest.mjs";

/**
 * Раскадровка ходьбы (10 кадров цикла) для boss_basic и boss_sushki через реальный
 * 2D-скиннинг (RigRenderer.drawSkinnedRig + skin2d.ts). Результат: .artifacts/stage5/walk_frames_check.png
 */
const BASES = ["boss_basic", "boss_sushki"];
const FRAMES = 10;
const PARTS = ["leg_back", "leg_front", "arm_back", "arm_front", "head", "torso"];
const outDir = path.join(root, ".artifacts", "stage5");
fs.mkdirSync(outDir, { recursive: true });

const entry = `
import { RigRenderer } from "./src/game/RigRenderer";
import { WALK_TRACKS, WALK_TRACKS_DOWN, buildZombieRigLayers, armStyleFor } from "./src/game/zombieAnim";

const load = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error("image load failed"));
  img.src = src;
});

window.__renderWalk = async (imagesByBase, bases, frames) => {
  const cellW = 220, cellH = 250, labelH = 20, rowLabelW = 8;
  const canvas = document.createElement("canvas");
  canvas.width = cellW * frames + rowLabelW;
  canvas.height = (cellH + labelH) * bases.length + 8;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#c4dcc4";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = "13px sans-serif";
  ctx.textBaseline = "top";

  for (let bi = 0; bi < bases.length; bi++) {
    const base = bases[bi];
    const images = {};
    for (const [id, url] of Object.entries(imagesByBase[base])) images[id] = await load(url);
    const provider = {
      get: (id) => images[id],
      getDrawable: (id) => images[id],
      drawUnitAnchored: () => false,
      drawCentered: () => false,
    };
    const rig = new RigRenderer(provider);
    const tracks = armStyleFor(base) === "down" ? WALK_TRACKS_DOWN : WALK_TRACKS;
    const layers = buildZombieRigLayers(base, "", tracks);
    const rowY = 4 + bi * (cellH + labelH);

    for (let i = 0; i < frames; i++) {
      const t = i / frames;
      const cx = i * cellW + cellW / 2;
      const cy = rowY + 86;
      ctx.fillStyle = i % 2 === 0 ? "#b9d3b9" : "#cde3cd";
      ctx.fillRect(i * cellW, rowY, cellW, cellH);
      // линия пола под ступнями (низ спрайта ~290 px из 320 → +130 * 0.62 ≈ +81)
      ctx.strokeStyle = "#7d9b7d";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(i * cellW + 8, cy + 82);
      ctx.lineTo(i * cellW + cellW - 8, cy + 82);
      ctx.stroke();
      ctx.save();
      ctx.translate(cx, cy);
      const scale = 0.62;
      rig.drawSkinnedRig(ctx, layers, 0, 0, tracks, t, { base, scale });
      ctx.restore();
      ctx.fillStyle = "#22331f";
      ctx.fillText(base + "  t=" + t.toFixed(2), i * cellW + 6, rowY + cellH - 17);
    }
  }
  return canvas.toDataURL("image/png");
};
`;

const bundle = buildSync({
  stdin: { contents: entry, resolveDir: root, loader: "ts", sourcefile: "walk-frames-entry.ts" },
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  target: "es2020",
  logLevel: "warning",
});
const js = bundle.outputFiles[0].text;

const imagesByBase = {};
for (const base of BASES) {
  imagesByBase[base] = {};
  for (const part of PARTS) {
    const id = `${base}_${part}`;
    const buf = fs.readFileSync(path.join(root, "public", "assets", "sprites", "units", `${id}.png`));
    imagesByBase[base][id] = `data:image/png;base64,${buf.toString("base64")}`;
  }
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: js });
  const dataUrl = await page.evaluate(
    ([images, bases, frames]) => window.__renderWalk(images, bases, frames),
    [imagesByBase, BASES, FRAMES]
  );
  const outFile = path.join(outDir, "walk_frames_check.png");
  fs.writeFileSync(outFile, Buffer.from(dataUrl.split(",")[1], "base64"));
  console.log(`walk frames check written: ${outFile} (${BASES.join(", ")}, ${FRAMES} frames each)`);
} finally {
  await browser.close();
}
