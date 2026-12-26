import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Загружает из TypeScript-исходников список ID ассетов, которые игра обязана загрузить:
 * стадии, MISC_IDS и ключи PLANTS + ZOMBIES.
 */
export async function loadAssetManifest() {
  const entry = `
    export { MISC_IDS, STAGE_IDS } from "./src/assets/AssetLoader.ts";
    export { PLANTS } from "./src/config/plants.ts";
    export { ZOMBIES } from "./src/config/zombies.ts";
  `;
  const result = buildSync({
    stdin: { contents: entry, resolveDir: projectRoot, loader: "ts", sourcefile: "asset-manifest-entry.ts" },
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    logLevel: "silent",
  });
  const code = result.outputFiles[0].text;
  const mod = await import(`data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`);
  const stageIds = [...mod.STAGE_IDS];
  const miscIds = [...mod.MISC_IDS];
  const unitIds = [...new Set([...Object.keys(mod.PLANTS), ...Object.keys(mod.ZOMBIES), ...miscIds])];
  return { stageIds, miscIds, unitIds };
}
