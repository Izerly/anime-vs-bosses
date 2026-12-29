import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();

test("mobile PWA assets, manifest, service worker and icons exist cleanly", () => {
  const manifestPath = path.join(root, "public", "manifest.webmanifest");
  assert.equal(fs.existsSync(manifestPath), true, "manifest.webmanifest exists");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
    name: string;
    display: string;
    orientation: string;
    icons: { src: string; sizes: string }[];
  };
  assert.equal(manifest.display, "fullscreen");
  assert.equal(manifest.orientation, "landscape");
  assert.ok(manifest.icons.length >= 2);
  for (const ic of manifest.icons) {
    const iconFile = path.join(root, "public", ic.src.replace(/^\.\//, ""));
    assert.equal(fs.existsSync(iconFile), true, `icon file exists: ${ic.src}`);
  }
  assert.equal(fs.existsSync(path.join(root, "public", "icons", "apple-touch-icon.png")), true);
  assert.equal(fs.existsSync(path.join(root, "public", "sw.js")), true);

  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.ok(html.includes('name="apple-mobile-web-app-capable"'), "iOS web-app-capable meta present");
  assert.ok(html.includes('rel="manifest"'), "manifest link present");
});

test("mobile touch gestures (drag-to-plant, drag-to-shovel, swipe-collect) & glow cache wired cleanly", () => {
  const engineSrc = fs.readFileSync(path.join(root, "src", "game", "GameEngine.ts"), "utf8");
  const mainSrc = fs.readFileSync(path.join(root, "src", "main.ts"), "utf8");
  const cssSrc = fs.readFileSync(path.join(root, "src", "styles.css"), "utf8");

  assert.ok(engineSrc.includes("public touchMode ="), "GameEngine tracks touchMode");
  assert.ok(engineSrc.includes("private collectSunsAt("), "GameEngine has unified sun collection helper");
  assert.ok(engineSrc.includes("public pointerUp("), "GameEngine handles pointerUp for drag-to-plant & swipe");
  assert.ok(!engineSrc.includes("createRadialGradient(px, fy - 48"), "sunflower glow uses cached drawGlow");
  assert.ok(!engineSrc.includes("createRadialGradient(cx, cy, rad"), "fog clouds use cached drawGlow");

  assert.ok(mainSrc.includes("visualViewport"), "main.ts adapts to iOS/Android visualViewport");
  assert.ok(mainSrc.includes("game.pointerUp("), "main.ts forwards pointerup/pointercancel to GameEngine");
  assert.ok(mainSrc.includes("serviceWorker.register"), "main.ts registers PWA service worker on http/https");

  assert.ok(cssSrc.includes("touch-action: pan-y"), "scrollable panels & SeedChooser allow vertical touch scroll");
  assert.ok(cssSrc.includes("env(safe-area-inset"), "CSS respects mobile notch/safe-area");
});

test("Android Capacitor platform and GitHub Actions APK/Pages workflow configured cleanly", () => {
  assert.equal(fs.existsSync(path.join(root, "capacitor.config.ts")), true);
  assert.equal(fs.existsSync(path.join(root, "android", "app", "src", "main", "AndroidManifest.xml")), true);
  const androidManifest = fs.readFileSync(path.join(root, "android", "app", "src", "main", "AndroidManifest.xml"), "utf8");
  assert.ok(androidManifest.includes('android:screenOrientation="sensorLandscape"'));
  assert.equal(fs.existsSync(path.join(root, ".github", "workflows", "deploy-and-apk.yml")), true);
  assert.equal(fs.existsSync(path.join(root, "netlify.toml")), true);
});
