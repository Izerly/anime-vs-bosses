import assert from "node:assert/strict";
import test from "node:test";
import { BUILTIN_TRACKS, MusicPlayer } from "../../src/audio/MusicPlayer";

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
