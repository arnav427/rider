import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  NPC_ACTIVE_LIMIT,
  NPC_CIVILIAN_ROSTER,
  NPC_CROSSFADE_SEC,
  NPC_DESPAWN_DIST_M,
  NPC_DRIVER_SEAT_OFFSET_Y,
  NPC_MODEL_FILES,
  NPC_NAMEPLATE_DIST_M,
  NPC_NO_CULL_DIST_M,
  NPC_POLICE_ROSTER,
  NPC_RESPAWN_AFTER_DEATH_SEC,
  NPC_ROSTER,
  NPC_THROTTLE_DIST_M,
  NPC_THROTTLE_STEP_SEC,
  NpcModelPool,
  pickDistinctRosterSequence,
  pickReplacementRosterEntry,
} from '../index';

let passed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function readGlbJson(filePath: string): {
  nodes?: Array<{ name?: string }>;
  meshes?: Array<{ name?: string }>;
  skins?: Array<{ joints?: number[] }>;
  animations?: Array<{ name?: string }>;
} {
  const buf = fs.readFileSync(filePath);
  const magic = buf.toString('ascii', 0, 4);
  assert.equal(magic, 'glTF', `${filePath} is not a valid GLB`);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
}

// 1. All 8 GLB files staged with exact byte parity
test('All 8 npc_*.glb files exist in public/assets/characters/npc/ with exact byte parity', () => {
  assert.equal(NPC_MODEL_FILES.length, 8);
  for (const file of NPC_MODEL_FILES) {
    const rootBuf = fs.readFileSync(file);
    const stagedPath = path.join('public/assets/characters/npc', file);
    const stagedBuf = fs.readFileSync(stagedPath);
    assert.equal(stagedBuf.length, rootBuf.length, `Size mismatch for ${file}`);
    assert.equal(stagedBuf.equals(rootBuf), true, `Byte mismatch for ${file}`);
  }
});

// 2. Rig topology: 53 bones, 4 meshes (outfit, skin, hair, eyes), 6 required animation clips
test('All 8 npc_*.glb models share 53-bone skin, 4 meshes, and 6 required clips', () => {
  const requiredClips = ['Idle', 'Walk', 'Run', 'Drive', 'HitReact', 'Death'];
  const requiredMeshes = ['outfit', 'skin', 'hair', 'eyes'];

  for (const file of NPC_MODEL_FILES) {
    const gltf = readGlbJson(path.join('public/assets/characters/npc', file));
    assert.equal(gltf.skins?.[0]?.joints?.length, 53, `${file} expected 53 bones`);

    const meshNames = (gltf.meshes ?? []).map((m) => (m.name ?? '').toLowerCase());
    assert.equal(meshNames.length, 4, `${file} expected 4 meshes`);
    for (const req of requiredMeshes) {
      assert.ok(meshNames.some((n) => n.includes(req)), `${file} missing mesh containing "${req}"`);
    }

    const clipNames = new Set((gltf.animations ?? []).map((a) => a.name ?? ''));
    for (const req of requiredClips) {
      assert.ok(clipNames.has(req), `${file} missing clip "${req}"`);
    }

    const nodeNames = new Set((gltf.nodes ?? []).map((n) => n.name ?? ''));
    assert.ok(nodeNames.has('foot_l') && nodeNames.has('foot_r'), `${file} missing foot bones for clipping guard`);
  }
});

// 3. Roster JSON parity and uniqueness
test('NPC_ROSTER matches npc_roster.json with 40 unique ids/names (35 civilian, 5 police)', () => {
  const rawJson = fs.readFileSync('public/assets/characters/npc/npc_roster.json', 'utf8');
  const parsed = JSON.parse(rawJson) as Array<{ id: string; name: string; model: string; role: string }>;
  assert.equal(parsed.length, 40);
  assert.equal(NPC_ROSTER.length, 40);
  assert.equal(NPC_CIVILIAN_ROSTER.length, 35);
  assert.equal(NPC_POLICE_ROSTER.length, 5);

  const ids = new Set<string>();
  const names = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const jsonEntry = parsed[i];
    const tsEntry = NPC_ROSTER[i];
    assert.equal(tsEntry.id, jsonEntry.id);
    assert.equal(tsEntry.name, jsonEntry.name);
    assert.equal(tsEntry.model, jsonEntry.model);
    assert.equal(tsEntry.role, jsonEntry.role);
    assert.ok(!ids.has(tsEntry.id), `Duplicate id ${tsEntry.id}`);
    assert.ok(!names.has(tsEntry.name), `Duplicate name ${tsEntry.name}`);
    ids.add(tsEntry.id);
    names.add(tsEntry.name);

    // Verify only npc_police.glb carries role === "police"
    if (tsEntry.role === 'police') {
      assert.equal(tsEntry.model, 'npc_police.glb');
    } else {
      assert.notEqual(tsEntry.model, 'npc_police.glb');
    }
  }
});

// 4. No two adjacent NPCs share the same appearance model
test('pickDistinctRosterSequence never places identical models adjacent', () => {
  const seq = pickDistinctRosterSequence(NPC_CIVILIAN_ROSTER, 12);
  assert.equal(seq.length, 12);
  const usedIds = new Set<string>();
  for (let i = 0; i < seq.length; i++) {
    assert.ok(!usedIds.has(seq[i].id), 'Duplicate id in sequence');
    usedIds.add(seq[i].id);
    if (i > 0) {
      assert.notEqual(seq[i].model, seq[i - 1].model, `Adjacent identical model at index ${i}`);
    }
  }
});

// 5. Replacement roster entry after 20s death always uses a different id and name
test('pickReplacementRosterEntry returns a different id and name and avoids nearby models', () => {
  const prev = NPC_CIVILIAN_ROSTER[0];
  const activeIds = new Set([prev.id]);
  const nearbyModels = new Set([prev.model]);
  for (let i = 0; i < 20; i++) {
    const next = pickReplacementRosterEntry(prev.id, prev.name, activeIds, 'civilian', nearbyModels);
    assert.notEqual(next.id, prev.id);
    assert.notEqual(next.name, prev.name);
    assert.equal(next.role, 'civilian');
    assert.notEqual(next.model, prev.model);
  }

  const prevPol = NPC_POLICE_ROSTER[0];
  const nextPol = pickReplacementRosterEntry(prevPol.id, prevPol.name, new Set([prevPol.id]), 'police');
  assert.notEqual(nextPol.id, prevPol.id);
  assert.notEqual(nextPol.name, prevPol.name);
  assert.equal(nextPol.role, 'police');
});

// 6. Spec performance & animation constants
test('NPC performance, animation, and positioning constants match specification', () => {
  assert.equal(NPC_CROSSFADE_SEC, 0.2);
  assert.equal(NPC_ACTIVE_LIMIT, 12);
  assert.equal(NPC_DESPAWN_DIST_M, 80);
  assert.equal(NPC_THROTTLE_DIST_M, 30);
  assert.equal(NPC_THROTTLE_STEP_SEC, 0.1); // 10 fps beyond 30 m
  assert.equal(NPC_NAMEPLATE_DIST_M, 8);
  assert.ok(NPC_NO_CULL_DIST_M > 0 && NPC_NO_CULL_DIST_M <= NPC_THROTTLE_DIST_M);
  assert.equal(NPC_RESPAWN_AFTER_DEATH_SEC, 20);
  assert.equal(NPC_DRIVER_SEAT_OFFSET_Y, -0.5);
});

// 7. NpcModelPool reuses released actors and resets identity cleanly
test('NpcModelPool recycles released actors with updated roster identity', () => {
  const pool = new NpcModelPool();
  const a1 = pool.acquire(NPC_CIVILIAN_ROSTER[0]);
  assert.equal(a1.rosterId, NPC_CIVILIAN_ROSTER[0].id);
  assert.equal(a1.name, NPC_CIVILIAN_ROSTER[0].name);
  a1.triggerDeath();
  assert.equal(a1.isDeadState(), true);

  pool.release(a1);
  assert.equal(pool.getPoolStats().idlePooled, 1);

  const a2 = pool.acquire(NPC_CIVILIAN_ROSTER[1]); // same model npc_f1_casual.glb
  assert.equal(a2, a1, 'Expected pool to reuse the released actor instance');
  assert.equal(a2.rosterId, NPC_CIVILIAN_ROSTER[1].id);
  assert.equal(a2.name, NPC_CIVILIAN_ROSTER[1].name);
  assert.equal(a2.isDeadState(), false);
  assert.equal(pool.getPoolStats().idlePooled, 0);

  pool.release(a2);
  pool.disposeAll();
});

console.log(`\nNPC SYSTEM TESTS SUMMARY: ${passed} passed.`);
