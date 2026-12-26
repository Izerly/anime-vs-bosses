import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { build } from "esbuild";
import { projectRoot as root } from "./asset_manifest.mjs";

const outDir = path.join(root, ".artifacts", "unit");
fs.mkdirSync(outDir, { recursive: true });
const outfile = path.join(outDir, "all.test.mjs");

await build({
  entryPoints: [path.join(root, "tests", "unit", "all.test.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  outfile,
  logLevel: "warning",
});

const res = spawnSync(process.execPath, [outfile], { stdio: "inherit" });
process.exit(res.status ?? 1);
