import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BUILTIN_TRACKS, MusicPlayer } from "../../src/audio/MusicPlayer";
import { PLANT_FOOT_OFFSET_X, POT_PLANT_LIFT_Y, plantFootOffsetPx } from "../../src/game/plantAnim";

test("MusicPlayer: BUILTIN_TRACKS has 5 popular New Year tracks with valid notes", () => {
  assert.equal(BUILTIN_TRACKS.length, 5);
  const ids = new Set(BUILTIN_TRACKS.map((t) => t.id));
  assert.equal(ids.size, 5);
  for (const track of BUILTIN_TRACKS) {
    assert.ok(track.title.length > 4);
    assert.ok(track.stepMs > 100 && track.stepMs < 500);
    assert.ok(track.melody.length >= 20);
    for (const [freq, beats] of track.melody) {
      assert.ok(Number.isFinite(freq) && freq >= 0);
      assert.ok(Number.isFinite(beats) && beats > 0);
    }
  }
});

test("MusicPlayer: nextBuiltin cycles tracks, mute toggles, game mode lowers gain instead of stopping", () => {
  const player = new MusicPlayer();
  player.play();
  const seen = new Set<string>();
  for (let i = 0; i < BUILTIN_TRACKS.length; i++) {
    player.nextBuiltin();
    seen.add(player.getCurrentTrackTitle());
  }
  assert.equal(seen.size, BUILTIN_TRACKS.length);

  player.setVolume(0.8);
  player.fadeInMenu();
  assert.equal(player.inGame, false);
  const menuFadeTarget = (player as unknown as { fadeTarget: number }).fadeTarget;
  assert.ok(Math.abs(menuFadeTarget - 0.8) < 1e-9);

  player.fadeOutForGame();
  assert.equal(player.inGame, true);
  assert.equal(player.isPlaying, true);
  const gameFadeTarget = (player as unknown as { fadeTarget: number }).fadeTarget;
  assert.ok(Math.abs(gameFadeTarget - 0.8 * player.gameGainFactor) < 1e-9);
  assert.ok(gameFadeTarget < menuFadeTarget && gameFadeTarget > 0);

  const mutedAfterFirstToggle = player.toggleMute();
  assert.equal(mutedAfterFirstToggle, true);
  assert.equal((player as unknown as { fadeTarget: number }).fadeTarget, 0);
  const mutedAfterSecondToggle = player.toggleMute();
  assert.equal(mutedAfterSecondToggle, false);
  assert.ok((player as unknown as { fadeTarget: number }).fadeTarget > 0);

  player.pause();
});

test("MusicPlayer: auto-advances to next song when track ends both in menu and in game without looping", () => {
  const player = new MusicPlayer();
  player.play();

  // Menu: ending an audio track advances to a New Year builtin and stays unpaused
  player.fadeInMenu();
  player.handleTrackEnded();
  const afterAudioTitle = player.getCurrentTrackTitle();
  assert.ok(BUILTIN_TRACKS.some((t) => t.title === afterAudioTitle));
  assert.equal(player.isPlaying, true);
  assert.equal(player.inGame, false);

  // In-game: builtin tracks keep advancing automatically when each song finishes
  player.fadeOutForGame();
  const visited = new Set<string>([afterAudioTitle]);
  for (let i = 0; i < BUILTIN_TRACKS.length - 1; i++) {
    player.advanceAutoFallback();
    visited.add(player.getCurrentTrackTitle());
    assert.equal(player.inGame, true);
    assert.equal(player.isPlaying, true);
  }
  assert.equal(visited.size, BUILTIN_TRACKS.length);
  player.pause();
});

test("MusicPlayer audio elements disable loop=true and HUD omits 'След. песня'; pot lift centers roof plants", () => {
  const musicSrc = readFileSync("src/audio/MusicPlayer.ts", "utf8");
  assert.ok(!musicSrc.includes("audio.loop = true"), "audio.loop must be false so onended fires");
  assert.ok(musicSrc.includes("audio.onended"), "audio.onended must advance track");

  const gameSrc = readFileSync("src/game/GameEngine.ts", "utf8");
  assert.ok(!gameSrc.includes("След. песня"), "In-game HUD must not show 'След. песня' button");
  assert.ok(gameSrc.includes("Музыка: выкл"), "In-game HUD still exposes music mute toggle");

  assert.ok(POT_PLANT_LIFT_Y <= -50 && POT_PLANT_LIFT_Y >= -64);
  assert.ok((PLANT_FOOT_OFFSET_X.melon_pult ?? 0) < -0.1);
  assert.ok((PLANT_FOOT_OFFSET_X.kernel_pult ?? 0) < -0.05);
  assert.ok(plantFootOffsetPx("peashooter", 140) > 0);
  assert.equal(plantFootOffsetPx("sun_shroom", 140), 0);
});
