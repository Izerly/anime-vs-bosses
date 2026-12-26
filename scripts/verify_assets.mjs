import fs from "node:fs";
import path from "node:path";
import { projectRoot as root, loadAssetManifest } from "./asset_manifest.mjs";

const unitsDir = path.join(root, "public", "assets", "sprites", "units");
const stagesDir = path.join(root, "public", "assets", "sprites", "stages");
const layouts = JSON.parse(fs.readFileSync(path.join(root, "public", "assets", "sprites", "grid_layouts.json"), "utf8"));

const manifest = await loadAssetManifest();

for (const id of manifest.stageIds) {
  const p = path.join(stagesDir, `${id}.png`);
  if (!fs.existsSync(p) || fs.statSync(p).size < 10000) throw new Error(`Missing or empty stage: ${id}.png`);
}

const units = fs.readdirSync(unitsDir).filter((f) => f.endsWith(".png"));
if (units.length < 70) throw new Error(`Expected >=70 unit sprites, got ${units.length}`);
for (const u of units) {
  const sz = fs.statSync(path.join(unitsDir, u)).size;
  if (sz < 250) throw new Error(`Corrupt tiny unit sprite: ${u} (${sz} bytes)`);
}

// Все ID, перечисленные в PLANTS / ZOMBIES / MISC_IDS, обязаны иметь файл на диске.
const missingUnits = manifest.unitIds.filter((id) => !fs.existsSync(path.join(unitsDir, `${id}.png`)));
if (missingUnits.length > 0) {
  throw new Error(`Required unit sprites missing: ${missingUnits.join(", ")}`);
}

for (const loc of ["yard", "night", "pool", "roof"]) {
  const g = layouts[loc];
  const minH = loc === "roof" ? 540 : 600;
  if (!g || g.gridW < 900 || g.gridH < minH) throw new Error(`Grid too small for ${loc}: ${JSON.stringify(g)}`);
}

console.log("VERIFICATION PASSED:", {
  stages: manifest.stageIds.length,
  units: units.length,
  requiredUnitIds: manifest.unitIds.length,
  gridW: layouts.yard.gridW,
  gridH: layouts.yard.gridH,
});
