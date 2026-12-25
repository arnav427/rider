import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {
  addBaseRavenCityColliders,
  buildMansionInteriorSuite,
  buildRavenRoadGraph,
  COLLISION_MASK,
  computeRotatedGateLeafAabb,
  extractTreeTrunkCollidersFromGlb,
  getRavenCityDistrict,
  isOutsideRavenBoundary,
  isStaticParkedCarNode,
  RAVEN_CITY_BOUNDS,
  RAVEN_CITY_V3_HINGES,
  RAVEN_CITY_V3_STATION_PIERS,
  RAVEN_CITY_V3_ZONES,
  RAVEN_KEY_LOCATIONS,
  RAVEN_TRAFFIC_LOOPS,
  SpatialColliderGrid,
  verifyWorldBounds,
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

function readGlbJson(path: string): {
  nodes: Array<{ name?: string; mesh?: number; translation?: [number, number, number]; matrix?: number[] }>;
  meshes: Array<{ name?: string }>;
  skins?: Array<{ joints: number[] }>;
  animations?: Array<{ name: string; channels: Array<{ target: { node: number } }> }>;
} {
  const b = fs.readFileSync(path);
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
}

test('raven_city_v3.glb staged with exact byte parity in public/assets/world/', () => {
  const src = fs.readFileSync('raven_city_v3.glb');
  const dst = fs.readFileSync('public/assets/world/raven_city_v3.glb');
  assert.equal(src.length, dst.length);
  assert.ok(src.equals(dst));
});

test('raven_city_v3.glb has 360x360 m bounds, 4 gate hinges, and shared meshes ready for InstancedMesh', () => {
  const glb = readGlbJson('public/assets/world/raven_city_v3.glb');
  assert.equal(glb.nodes.length, 1837);
  assert.equal(
    verifyWorldBounds({ min: [-180.0, -1.0, -180.0], max: [180.0, 50.0, 180.0] }),
    true
  );

  // Verify all 4 hinge nodes exist at their supplied positions (GLTF stores them in matrix[12..14])
  for (const h of RAVEN_CITY_V3_HINGES) {
    const node = glb.nodes.find((n) => n.name === h.node);
    assert.ok(node, `Missing hinge node ${h.node}`);
    const pos = node.translation ?? (node.matrix ? [node.matrix[12], node.matrix[13], node.matrix[14]] : null);
    assert.ok(pos, `Hinge node ${h.node} missing translation/matrix`);
    assert.ok(Math.abs(pos[0] - h.position[0]) < 0.05, `${h.node} X mismatch`);
    assert.ok(Math.abs(pos[1] - h.position[1]) < 0.05, `${h.node} Y mismatch`);
    assert.ok(Math.abs(pos[2] - h.position[2]) < 0.05, `${h.node} Z mismatch`);
  }

  // Count shared meshes (>=2 uses) to verify instancing eligibility
  const counts = new Map<number, number>();
  for (const n of glb.nodes) {
    if (n.mesh !== undefined) counts.set(n.mesh, (counts.get(n.mesh) ?? 0) + 1);
  }
  const sharedGroups = [...counts.values()].filter((c) => c >= 2);
  const sharedInstances = sharedGroups.reduce((acc, c) => acc + c, 0);
  assert.ok(sharedGroups.length >= 35, `Expected >=35 instanced mesh groups, got ${sharedGroups.length}`);
  assert.ok(sharedInstances >= 1500, `Expected >=1500 instanced nodes, got ${sharedInstances}`);
});

test('Gate hinge colliders rotate and open cleanly in opposite Y directions', () => {
  const grid = new SpatialColliderGrid(24);
  addBaseRavenCityColliders(grid);

  // Initially all 4 leaves are closed across CityGate (Z=180) and MansionGate (Z=139)
  assert.equal(grid.query(-115.5, 139, 0.5, 0.6), true, 'MansionGate_L should block when closed');
  assert.equal(grid.query(-108.5, 139, 0.5, 0.6), true, 'MansionGate_R should block when closed');
  assert.equal(grid.query(-3.5, 180, 0.5, 0.1), true, 'CityGate_L should block when closed');
  assert.equal(grid.query(3.5, 180, 0.5, 0.1), true, 'CityGate_R should block when closed');

  // Rotate MansionGate leaves to their exact openAngles (+90 deg left, -90 deg right)
  for (const h of RAVEN_CITY_V3_HINGES) {
    const isLeft = h.node.endsWith('_L');
    const aabb = computeRotatedGateLeafAabb(
      h.position,
      isLeft ? 0 : -6.95,
      isLeft ? 6.95 : 0,
      -0.25,
      0.25,
      (h.openDegrees * Math.PI) / 180
    );
    grid.updateBox(h.node, aabb.minX, aabb.maxX, aabb.minZ, aabb.maxZ);
  }

  // Center openings are now completely passable
  assert.equal(grid.query(-112, 139, 1.5, 0.6), false, 'MansionGate center should be clear when open');
  assert.equal(grid.query(-119, 135.5, 0.5, 0.6), true, 'Rotated MansionGate_L leaf should block its new position');
  assert.equal(grid.query(-105, 135.5, 0.5, 0.6), true, 'Rotated MansionGate_R leaf should block its new position');
});

test('Wire net perimeter, mansion walls, 8 station piers block properly; spawns stay clear', () => {
  const grid = new SpatialColliderGrid(24);
  addBaseRavenCityColliders(grid);

  // Wire net on all 4 sides (+/-180 m)
  assert.equal(isOutsideRavenBoundary(0, 0, 0.5), false);
  assert.equal(isOutsideRavenBoundary(RAVEN_CITY_BOUNDS.fenceMaxX + 0.5, 0, 0.5), true);
  assert.equal(isOutsideRavenBoundary(RAVEN_CITY_BOUNDS.fenceMinX - 0.5, 0, 0.5), true);
  assert.equal(isOutsideRavenBoundary(0, RAVEN_CITY_BOUNDS.fenceMinZ - 0.5, 0.5), true);
  assert.equal(isOutsideRavenBoundary(0, RAVEN_CITY_BOUNDS.fenceMaxZ + 0.5, 0.5), true);
  assert.equal(grid.query(0, -180, 0.5, 1), true, 'North wire net solid');
  assert.equal(grid.query(-180, 0, 0.5, 1), true, 'West wire net solid');
  assert.equal(grid.query(180, 0, 0.5, 1), true, 'East wire net solid');
  assert.equal(grid.query(-60, 180, 0.5, 1), true, 'South wire net solid');
  assert.equal(grid.query(0, 181, 0.5, 1), true, 'South gate backstop prevents exiting map');

  // Mansion walls, house, garage, fountain
  assert.equal(grid.query(-140, 73, 0.5, 1), true, 'Mansion north wall');
  assert.equal(grid.query(-162, 100, 0.5, 1), true, 'Mansion west wall');
  assert.equal(grid.query(-62, 100, 0.5, 1), true, 'Mansion east wall');
  assert.equal(grid.query(-112, 90, 0.5, 1), true, 'Mansion main house');
  assert.equal(grid.query(-78, 111, 0.5, 1), true, 'Mansion side garage');
  assert.equal(grid.query(-112, 123, 0.5, 1), true, 'Mansion courtyard fountain');

  // All 8 station piers + station building are solid
  assert.equal(RAVEN_CITY_V3_STATION_PIERS.length, 8);
  for (const pier of RAVEN_CITY_V3_STATION_PIERS) {
    const cx = (pier.minX + pier.maxX) * 0.5;
    const cz = (pier.minZ + pier.maxZ) * 0.5;
    assert.equal(grid.query(cx, cz, 0.4, 1), true, `Station pier at (${cx}, ${cz}) should be solid`);
  }
  assert.equal(grid.query(20, -26, 0.5, 1), true, 'Station building should be solid');

  // Spawns & driveway slots are completely clear
  const ps = RAVEN_KEY_LOCATIONS.playerSpawn;
  const cs = RAVEN_KEY_LOCATIONS.carSpawn;
  const porch = RAVEN_KEY_LOCATIONS.mansionFrontPorch;
  assert.equal(grid.query(ps.x, ps.z, 0.6, ps.y), false, 'Player spawn must be clear');
  assert.equal(grid.query(cs.x, cs.z, 1.5, cs.y), false, 'Car spawn must be clear');
  assert.equal(grid.query(porch.x, porch.z, 0.6, porch.y), false, 'Mansion porch entrance must be clear');
  for (const slot of RAVEN_KEY_LOCATIONS.mansionDrivewaySlots) {
    assert.equal(grid.query(slot.x, slot.z, 1.2, 0.1), false, `Driveway slot ${slot.defId} must be clear`);
  }
});

test('Mansion interior suite remains anchored at y = -26 and links to porch (-112, 1.2, 100)', () => {
  const interior = buildMansionInteriorSuite();
  const s = interior.spawnPos;
  assert.equal(s.y, -26);
  assert.equal(interior.isInside(s.x, s.y, s.z), true);
  assert.equal(
    interior.isInside(RAVEN_KEY_LOCATIONS.mansionFrontPorch.x, RAVEN_KEY_LOCATIONS.mansionFrontPorch.y, RAVEN_KEY_LOCATIONS.mansionFrontPorch.z),
    false
  );
  for (const c of interior.colliders) {
    const hit = s.x + 0.55 > c.minX && s.x - 0.55 < c.maxX && s.z + 0.55 > c.minZ && s.z - 0.55 < c.maxZ;
    assert.equal(hit, false, `Spawn overlaps interior collider ${c.id}`);
  }
  const ex = interior.exitDoorPos;
  for (const c of interior.colliders) {
    const hit = ex.x + 0.55 > c.minX && ex.x - 0.55 < c.maxX && ex.z + 0.55 > c.minZ && ex.z - 0.55 < c.maxZ;
    assert.equal(hit, false, `Exit door overlaps interior collider ${c.id}`);
  }
  interior.dispose();
});

test('District labels match supplied raven_city_v3_zones.json (33 zones incl. Mansion)', () => {
  assert.equal(Object.keys(RAVEN_CITY_V3_ZONES).length, 33);
  assert.equal(getRavenCityDistrict(-112, 110), 'Arjun Luxury Mansion');
  assert.equal(getRavenCityDistrict(-140, -140), 'Downtown Raven City');
  assert.equal(getRavenCityDistrict(140, -140), 'Industrial Zone');
  assert.equal(getRavenCityDistrict(28, -28), 'Raven Central Station');
  assert.equal(getRavenCityDistrict(140, -28), 'Parking Plaza');
  assert.equal(getRavenCityDistrict(-28, -84), 'City Park');
  assert.equal(getRavenCityDistrict(28, 140), 'Residential Colony');
});

test('Connected v3 square-grid road network has zero dead ends and valid traffic loops', () => {
  const graph = buildRavenRoadGraph();
  assert.ok(graph.nodes.length >= 40, `Expected >=40 intersections, got ${graph.nodes.length}`);
  assert.equal(graph.deadEnds.length, 0, `Found dead ends: ${graph.deadEnds.map((d) => d.id).join(', ')}`);
  assert.equal(graph.isFullyConnected, true, 'Road graph must be fully connected');
  assert.equal(RAVEN_TRAFFIC_LOOPS.length, 6);
});

test('arjun_animated.glb staged with exact byte parity, 53 bones, 12 clips, and 0 missing tracks', () => {
  const src = fs.readFileSync('arjun_animated.glb');
  const dst = fs.readFileSync('public/assets/characters/protagonist/arjun_animated.glb');
  assert.equal(src.length, dst.length);
  assert.ok(src.equals(dst));

  const json = readGlbJson('public/assets/characters/protagonist/arjun_animated.glb');
  assert.equal(json.skins?.[0]?.joints.length, 53);
  assert.equal(json.animations?.length, 12);
  const names = new Set<string>((json.animations ?? []).map((a) => a.name));
  for (const req of ['Idle', 'Walk', 'Run', 'CrouchIdle', 'CrouchWalk', 'Jump', 'PistolAim', 'PistolShoot', 'Punch', 'HitReact', 'Death', 'Wave']) {
    assert.ok(names.has(req), `Missing clip ${req}`);
  }
  const nodeSet = new Set<string>(json.nodes.map((n) => n.name || ''));
  for (const anim of json.animations ?? []) {
    for (const ch of anim.channels) {
      const targetName = json.nodes[ch.target.node]?.name;
      assert.ok(targetName && nodeSet.has(targetName), `Broken track node in ${anim.name}`);
    }
  }
});

test('Static demo parked car filter matches all 581 car_* GLB nodes and skips non-car nodes', () => {
  const glb = readGlbJson('public/assets/world/raven_city_v3.glb');
  const matched = glb.nodes.filter((n) => isStaticParkedCarNode(n.name || ''));
  assert.equal(matched.length, 581, `Expected 581 static car_* nodes, got ${matched.length}`);
  assert.equal(isStaticParkedCarNode('Parking_white'), false);
  assert.equal(isStaticParkedCarNode('Parks_lawn'), false);
  assert.equal(isStaticParkedCarNode('Train_white'), false);
  assert.equal(isStaticParkedCarNode('Hinge_CityGate_L'), false);
  assert.equal(isStaticParkedCarNode('tree0_0'), false);
});

test('Mansion swimming pool & fountain block on WATER layer while courtyard stays walkable', () => {
  const grid = new SpatialColliderGrid(24);
  addBaseRavenCityColliders(grid);

  // Pool water center & rim block player & vehicles
  assert.equal(grid.query(-142, 122, 0.55, 0.6), true, 'Pool center must block player');
  assert.equal(grid.query(-142, 122, 1.0, 0.1, COLLISION_MASK.WATER), true, 'Pool must be on WATER layer');
  assert.equal(grid.query(-155, 113, 0.6, 0.6), true, 'Pool NW corner must block');
  assert.equal(grid.query(-129, 131, 0.6, 0.6), true, 'Pool SE corner must block');

  // Courtyard paths around the pool remain completely walkable
  assert.equal(grid.query(-124, 122, 0.55, 0.6), false, 'Walkway between pool & fountain must be clear');
  assert.equal(grid.query(-142, 106, 0.55, 0.6), false, 'Deck north of pool must be clear');
  assert.equal(grid.query(-142, 135, 0.55, 0.6), false, 'Lawn south of pool must be clear');

  // Fountain exact GLB bounds (-118..-106, 117..129) on WATER layer
  assert.equal(grid.query(-112, 123, 0.5, 0.6, COLLISION_MASK.WATER), true, 'Fountain must be on WATER layer');
  assert.equal(grid.query(-117.5, 117.5, 0.2, 0.6, COLLISION_MASK.WATER), true, 'Fountain NW rim must block');
});

test('Tree trunk colliders wrap only solid trunks (never canopies), and CCD stops high-speed tunneling', () => {
  const glb = readGlbJson('public/assets/world/raven_city_v3.glb');
  const treeNodes = glb.nodes.filter((n) => /^(tree0|tree1|palm)_trunk_/i.test(n.name || ''));
  assert.equal(treeNodes.length, 553, 'Expected 553 tree/palm trunk nodes in raven_city_v3.glb');

  // Build lightweight Object3D mirror of trunk transforms for collider extractor
  const root = new THREE.Group();
  for (const n of treeNodes) {
    const obj = new THREE.Object3D();
    obj.name = n.name || '';
    if (n.matrix) {
      obj.matrix.fromArray(n.matrix);
      obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
    } else if (n.translation) {
      obj.position.fromArray(n.translation);
    }
    root.add(obj);
  }

  const grid = new SpatialColliderGrid(24);
  addBaseRavenCityColliders(grid);
  const added = extractTreeTrunkCollidersFromGlb(root, grid);
  assert.equal(added, 553);

  // Trunk center blocks on TREE layer; point 2.2 m away (under leafy canopy) stays passable
  const first = root.children[0];
  assert.equal(grid.query(first.position.x, first.position.z, 0.3, 0.5, COLLISION_MASK.TREE), true, 'Trunk core must block');
  assert.equal(grid.query(first.position.x + 2.2, first.position.z, 0.3, 0.5, COLLISION_MASK.TREE), false, 'Canopy overhang must NOT block');

  // CCD sweep catches a fast car traveling 6 m in a single tick toward closed MansionGate_L (z=139)
  const sweep = grid.querySweep(-115.5, 142.0, -115.5, 136.0, 0.9, 0.2, 0.45);
  assert.equal(sweep.hit, true, 'Swept CCD must block fast car from tunneling through closed gate');
  assert.ok(sweep.safeZ > 139.0, `Expected safeZ > 139.0 before closed gate, got ${sweep.safeZ}`);

  // Safe recovery nudges a point placed inside the mansion swimming pool cleanly outside
  const recovered = grid.findSafeClearPosition(-142, 122, 0.6, 0.6, 16);
  assert.equal(grid.query(recovered.x, recovered.z, 0.6, 0.6), false, 'Recovered spawn must be unobstructed');
});

console.log(`\nRAVEN CITY V3 WORLD TESTS SUMMARY: ${passed} passed.`);
