import assert from "node:assert/strict";
import test from "node:test";
import { ZOMBIE_TACTICS } from "../../src/config/constants";
import { LEVELS } from "../../src/config/levels";
import { ZOMBIES } from "../../src/config/zombies";
import { buildEnemyBrief } from "../../src/game/EnemyScouting";

test("buildEnemyBrief: level 1 has basic zombie and flag bearer, both with a tactic", () => {
  const brief = buildEnemyBrief(LEVELS[0].waves);
  assert.deepEqual(brief.map((e) => e.id), ["boss_basic", "boss_garland_flag"]);
  assert.equal(brief[0].name, ZOMBIES.boss_basic.name);
  assert.ok(brief[0].tactic.length > 0);
  assert.ok(brief[1].tactic.length > 0);
});

test("buildEnemyBrief: unique ids, no duplicates, all have name and tactic", () => {
  for (const lv of LEVELS) {
    const brief = buildEnemyBrief(lv.waves);
    const ids = brief.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, `duplicate enemy brief in L${lv.id}`);
    assert.ok(ids.length >= 1);
    for (const entry of brief) {
      assert.ok(ZOMBIES[entry.id], `unknown id ${entry.id} in L${lv.id}`);
      assert.ok(entry.name.length > 0, `empty name ${entry.id}`);
      assert.ok(entry.tactic.length > 0, `empty tactic ${entry.id} (add to ZOMBIE_TACTICS)`);
      assert.equal(entry.tactic, ZOMBIE_TACTICS[entry.id]);
    }
  }
});

test("buildEnemyBrief: late roof level includes heavy threats and bosses of 30/40", () => {
  const roof34 = buildEnemyBrief(LEVELS[33].waves).map((e) => e.id);
  assert.ok(roof34.length > 1);
  assert.ok(roof34.includes("boss_bucket_pot"));

  const ids30 = buildEnemyBrief(LEVELS[29].waves).map((e) => e.id);
  assert.ok(ids30.includes("boss_mega_gargantuar"));

  const ids40 = buildEnemyBrief(LEVELS[39].waves).map((e) => e.id);
  assert.ok(ids40.includes("boss_super_snowmobile"));
});

test("every zombie in ZOMBIES has a tactic for the seed chooser panel", () => {
  for (const id of Object.keys(ZOMBIES)) {
    assert.ok(ZOMBIE_TACTICS[id] && ZOMBIE_TACTICS[id].length > 0, `missing tactic for ${id}`);
  }
});
