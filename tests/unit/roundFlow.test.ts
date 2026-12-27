import assert from "node:assert/strict";
import test from "node:test";
import { TIMINGS } from "../../src/config/timings";
import {
  CAMERA_SHIFT_PX,
  CAMERA_ZOOM,
  READY_BANNER_LABEL,
  RoundFlow,
  readyBannerAt,
} from "../../src/game/RoundFlow";

test("RoundFlow: skipIntro starts directly in play", () => {
  const flow = new RoundFlow({ skipIntro: true });
  assert.equal(flow.phase, "play");
  flow.update(1);
  assert.equal(flow.phase, "play");
  assert.equal(flow.cameraX, 0);
  assert.equal(flow.zoom, 1);
  assert.equal(flow.banner, "none");
  assert.equal(flow.bannerLabel, "");
});

test("readyBannerAt: boundaries match TIMINGS.round", () => {
  const r = TIMINGS.round;
  assert.equal(readyBannerAt(0), "ready");
  assert.equal(readyBannerAt(r.readySec - 1e-6), "ready");
  assert.equal(readyBannerAt(r.readySec), "set");
  assert.equal(readyBannerAt(r.readySec + r.setSec - 1e-6), "set");
  assert.equal(readyBannerAt(r.readySec + r.setSec), "plant");
  assert.equal(readyBannerAt(r.readySec + r.setSec + r.plantSec - 1e-6), "plant");
  assert.equal(readyBannerAt(r.readySec + r.setSec + r.plantSec), "none");
  assert.equal(READY_BANNER_LABEL.ready, "НА СТАРТ!");
  assert.equal(READY_BANNER_LABEL.set, "ВНИМАНИЕ!");
  assert.equal(READY_BANNER_LABEL.plant, "САЖАЙ!");
});

test("RoundFlow: full sequence pan right -> seed_choose -> pan left -> ready/set/plant -> play", () => {
  const r = TIMINGS.round;
  const flow = new RoundFlow();
  assert.equal(flow.phase, "intro_pan_right");

  flow.update(r.introPanRightSec / 2);
  assert.equal(flow.phase, "intro_pan_right");
  assert.ok(Math.abs(flow.cameraX - CAMERA_SHIFT_PX / 2) < 1e-6);
  assert.ok(Math.abs(flow.zoom - (1 + (CAMERA_ZOOM - 1) / 2)) < 1e-9);

  flow.update(r.introPanRightSec / 2 + 0.01);
  assert.equal(flow.phase, "seed_choose");
  assert.equal(flow.cameraX, CAMERA_SHIFT_PX);
  assert.equal(flow.zoom, CAMERA_ZOOM);

  flow.update(5);
  assert.equal(flow.phase, "seed_choose");

  flow.confirmSeedChoose();
  assert.equal(flow.phase, "intro_pan_left");
  flow.update(r.introPanLeftSec / 2);
  assert.ok(Math.abs(flow.cameraX - CAMERA_SHIFT_PX / 2) < 1e-6);
  flow.update(r.introPanLeftSec / 2 + 0.01);
  assert.equal(flow.phase, "ready_set_plant");
  assert.equal(flow.cameraX, 0);
  assert.equal(flow.zoom, 1);

  flow.update(r.readySec / 2);
  assert.equal(flow.banner, "ready");
  assert.equal(flow.bannerLabel, "НА СТАРТ!");
  assert.ok(Math.abs(flow.bannerProgress - 0.5) < 1e-9);

  flow.update(r.readySec / 2 + r.setSec / 2);
  assert.equal(flow.banner, "set");
  assert.equal(flow.bannerLabel, "ВНИМАНИЕ!");
  assert.ok(Math.abs(flow.bannerProgress - 0.5) < 1e-9);

  flow.update(r.setSec / 2 + r.plantSec / 2);
  assert.equal(flow.banner, "plant");
  assert.equal(flow.bannerLabel, "САЖАЙ!");
  assert.ok(Math.abs(flow.bannerProgress - 0.5) < 1e-9);

  flow.update(r.plantSec / 2 + 0.01);
  assert.equal(flow.phase, "play");
  assert.equal(flow.banner, "none");
});

test("RoundFlow: confirm only works in seed_choose; skipIntro/finish/reset", () => {
  const flow = new RoundFlow();
  flow.confirmSeedChoose();
  assert.equal(flow.phase, "intro_pan_right");
  flow.update(TIMINGS.round.introPanRightSec + 0.01);
  assert.equal(flow.phase, "seed_choose");
  flow.skipIntro();
  assert.equal(flow.phase, "play");
  assert.equal(flow.cameraX, 0);
  assert.equal(flow.zoom, 1);

  flow.finish("won");
  assert.equal(flow.phase, "won");
  flow.finish("lost");
  assert.equal(flow.phase, "lost");
  flow.reset(false);
  assert.equal(flow.phase, "intro_pan_right");
  flow.reset(true);
  assert.equal(flow.phase, "play");
});

test("RoundFlow: skipSeedChoose goes straight to intro_pan_left only from seed_choose", () => {
  const flow = new RoundFlow();
  flow.skipSeedChoose();
  assert.equal(flow.phase, "intro_pan_right");
  flow.update(TIMINGS.round.introPanRightSec + 0.01);
  assert.equal(flow.phase, "seed_choose");
  flow.skipSeedChoose();
  assert.equal(flow.phase, "intro_pan_left");
  flow.update(TIMINGS.round.introPanLeftSec + 0.01);
  assert.equal(flow.phase, "ready_set_plant");
});
