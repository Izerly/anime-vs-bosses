import fs from "node:fs";
import path from "node:path";

const root = "C:\\Users\\pport\\.gemini\\antigravity\\scratch\\anime-vs-bosses";
const unitsDir = path.join(root, "public", "assets", "sprites", "units");
const stagesDir = path.join(root, "public", "assets", "sprites", "stages");
const layouts = JSON.parse(fs.readFileSync(path.join(root, "public", "assets", "sprites", "grid_layouts.json"), "utf8"));

const requiredStages = ["stage_yard_day.png", "stage_yard_night.png", "stage_pool.png", "stage_roof.png"];
for (const s of requiredStages) {
  const p = path.join(stagesDir, s);
  if (!fs.existsSync(p) || fs.statSync(p).size < 10000) throw new Error(`Missing or empty stage: ${s}`);
}

const units = fs.readdirSync(unitsDir).filter((f) => f.endsWith(".png"));
if (units.length < 70) throw new Error(`Expected >=70 unit sprites, got ${units.length}`);
for (const u of units) {
  const sz = fs.statSync(path.join(unitsDir, u)).size;
  if (sz < 250) throw new Error(`Corrupt tiny unit sprite: ${u} (${sz} bytes)`);
}

for (const loc of ["yard", "night", "pool", "roof"]) {
  const g = layouts[loc];
  const minH = loc === "roof" ? 540 : 600;
  if (!g || g.gridW < 900 || g.gridH < minH) throw new Error(`Grid too small for ${loc}: ${JSON.stringify(g)}`);
}

console.log("VERIFICATION PASSED:", { stages: requiredStages.length, units: units.length, gridW: layouts.yard.gridW, gridH: layouts.yard.gridH });
