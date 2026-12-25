import type { AchievementDef, LandmarkDef, MissionDef, RampDef, RegionId, RegionInfo } from '../types';

export const WORLD_HALF_SIZE = 680; // Playable border ±680m (1.36km x 1.36km)

export const REGIONS: Record<RegionId, RegionInfo> = {
  city: {
    id: 'city',
    name: 'Modern City',
    tagline: 'Metro towers, bustling markets, flyover & signal junctions',
    color: '#38bdf8',
    center: { x: 0, z: 0 },
    radius: 260,
    spawn: { x: 0, z: 68, heading: 0 },
    unlockLevel: 1,
  },
  highway: {
    id: 'highway',
    name: 'NH-44 Highway',
    tagline: 'Multi-lane national expressway, bridges & roadside dhabas',
    color: '#f59e0b',
    center: { x: 0, z: -310 },
    radius: 170,
    spawn: { x: 6, z: -260, heading: 0 },
    unlockLevel: 1,
  },
  village: {
    id: 'village',
    name: 'Indian Village',
    tagline: 'Lush mustard & paddy farms, dirt trails & terracotta homes',
    color: '#4ade80',
    center: { x: 355, z: -20 },
    radius: 210,
    spawn: { x: 250, z: 0, heading: Math.PI / 2 },
    unlockLevel: 1,
  },
  mountain: {
    id: 'mountain',
    name: 'Himalayan Pass',
    tagline: 'Winding mountain curves, rock tunnel & valley hairpins',
    color: '#a78bfa',
    center: { x: -340, z: -310 },
    radius: 220,
    spawn: { x: -200, z: -200, heading: -Math.PI * 0.72 },
    unlockLevel: 1,
  },
  desert: {
    id: 'desert',
    name: 'Thar Desert',
    tagline: 'Golden sand dunes, oasis settlements & endless desert road',
    color: '#fb923c',
    center: { x: 340, z: 330 },
    radius: 220,
    spawn: { x: 220, z: 220, heading: Math.PI * 0.75 },
    unlockLevel: 1,
  },
};

export const REGION_LIST: RegionInfo[] = [
  REGIONS.city,
  REGIONS.highway,
  REGIONS.village,
  REGIONS.mountain,
  REGIONS.desert,
];

export const LANDMARKS: LandmarkDef[] = [
  { id: 'garage_city', name: 'Metro Custom Garage', region: 'city', type: 'garage', x: -36, z: 42 },
  { id: 'petrol_city', name: 'Bharat Fuel Station', region: 'city', type: 'petrol', x: 38, z: 42 },
  { id: 'market_city', name: 'Bazaar Chowk Market', region: 'city', type: 'market', x: 0, z: -16 },
  { id: 'flyover_city', name: 'MG Road Flyover', region: 'city', type: 'flyover', x: -110, z: 0 },
  { id: 'dhaba_highway', name: 'Sher-e-Punjab Dhaba', region: 'highway', type: 'dhaba', x: 42, z: -320 },
  { id: 'petrol_highway', name: 'NH-44 Highway Fuel', region: 'highway', type: 'petrol', x: -42, z: -360 },
  { id: 'temple_village', name: 'Village Temple Arch', region: 'village', type: 'temple', x: 370, z: -42 },
  { id: 'market_village', name: 'Haat Bazaar', region: 'village', type: 'market', x: 320, z: 28 },
  { id: 'tunnel_mountain', name: 'Rohtang Rock Tunnel', region: 'mountain', type: 'tunnel', x: -360, z: -320 },
  { id: 'oasis_desert', name: 'Jaisalmer Oasis Camp', region: 'desert', type: 'oasis', x: 350, z: 340 },
  { id: 'petrol_desert', name: 'Dune Outpost Fuel', region: 'desert', type: 'petrol', x: 250, z: 270 },
];

export const RAMPS: RampDef[] = [
  { x: 18, z: -120, heading: 0, width: 7, length: 16, height: 3.4, region: 'city' },
  { x: -110, z: 120, heading: Math.PI, width: 7, length: 18, height: 4.0, region: 'city' },
  { x: 14, z: -390, heading: 0, width: 8, length: 18, height: 4.2, region: 'highway' },
  { x: -14, z: -480, heading: Math.PI, width: 8, length: 18, height: 4.2, region: 'highway' },
  { x: 300, z: -18, heading: Math.PI / 2, width: 6.5, length: 14, height: 3.1, region: 'village' },
  { x: 290, z: 290, heading: Math.PI * 0.75, width: 8, length: 17, height: 4.4, region: 'desert' },
  { x: 390, z: 380, heading: -Math.PI * 0.25, width: 8, length: 16, height: 4.0, region: 'desert' },
  { x: -240, z: -260, heading: -Math.PI * 0.7, width: 6.5, length: 14, height: 3.0, region: 'mountain' },
];

// Deterministic ground height function shared between terrain mesh, road placement, physics, and props!
export function getMountainFactor(x: number, z: number): number {
  const dx = x - -350;
  const dz = z - -320;
  const dist = Math.hypot(dx, dz);
  if (dist > 290) return 0;
  const t = 1 - dist / 290;
  return t * t * (3 - 2 * t);
}

export function getDesertFactor(x: number, z: number): number {
  const dx = x - 340;
  const dz = z - 330;
  const dist = Math.hypot(dx, dz);
  if (dist > 310) return 0;
  const t = 1 - dist / 310;
  return t * t * (3 - 2 * t);
}

export function isOnFlatRoadCorridor(x: number, z: number): boolean {
  // City central grid
  if (Math.abs(x) < 175 && Math.abs(z) < 175) return true;
  // Main North-South NH-44 Highway
  if (Math.abs(x) < 28 && z > -640 && z < 440) return true;
  // Village east road
  if (x >= 0 && x <= 560 && Math.abs(z) < 24) return true;
  // Desert diagonal highway
  if (x > 0 && z > 0) {
    const diagDist = Math.abs(x - z);
    if (diagDist < 24 && Math.hypot(x, z) < 620) return true;
  }
  return false;
}

// Elevated city flyover on x = -110 running north-south from z = -120 to z = 120
export const FLYOVER = {
  x: -110,
  width: 14,
  zStart: -120,
  zEnd: 120,
  deckHeight: 7.5,
  rampLength: 42,
};

export function getFlyoverHeight(x: number, z: number): number | null {
  if (Math.abs(x - FLYOVER.x) > FLYOVER.width * 0.5) return null;
  if (z < FLYOVER.zStart || z > FLYOVER.zEnd) return null;
  const dStart = z - FLYOVER.zStart;
  const dEnd = FLYOVER.zEnd - z;
  const edge = Math.min(dStart, dEnd);
  if (edge < FLYOVER.rampLength) {
    const t = edge / FLYOVER.rampLength;
    return FLYOVER.deckHeight * (t * t * (3 - 2 * t));
  }
  return FLYOVER.deckHeight;
}

// Check if on any jump ramp
export function getRampHeight(x: number, z: number): number | null {
  for (let i = 0; i < RAMPS.length; i++) {
    const r = RAMPS[i];
    const dx = x - r.x;
    const dz = z - r.z;
    const sin = Math.sin(r.heading);
    const cos = Math.cos(r.heading);
    // Forward direction is (-sin, -cos) in Three.js standard yaw
    const localForward = -dx * sin - dz * cos;
    const localSide = dx * cos - dz * sin;
    if (Math.abs(localSide) <= r.width * 0.5 && Math.abs(localForward) <= r.length * 0.5) {
      const t = (localForward + r.length * 0.5) / r.length; // 0 at base, 1 at lip
      return t * r.height;
    }
  }
  return null;
}

// Natural rolling terrain elevation (excludes flyover & jump ramps)
export function getTerrainHeight(x: number, z: number): number {
  let h = 0;

  // Mountain region smooth rising plateau + peaks outside road
  const mFactor = getMountainFactor(x, z);
  if (mFactor > 0) {
    // Keep mountain pass road corridor gently sloped
    const roadDist = Math.abs(Math.hypot(x + 350, z + 320) - 125);
    const tunnelDist = Math.hypot(x + 360, z + 320);
    const nearRoad = Math.max(0, 1 - roadDist / 26);
    const baseSlope = mFactor * 16;
    const peaks =
      (Math.sin(x * 0.022) * Math.cos(z * 0.024) * 18 +
        Math.sin(x * 0.05 + z * 0.04) * 7 +
        22) *
      mFactor;
    // Flatten tunnel approach & inner ring road slightly so bikes ride cleanly
    const flatten = Math.max(nearRoad * 0.88, tunnelDist < 55 ? 0.92 : 0);
    h += baseSlope * 0.55 + peaks * (1 - flatten);
  }

  // Desert rolling dunes (flattened on desert highway)
  const dFactor = getDesertFactor(x, z);
  if (dFactor > 0 && !isOnFlatRoadCorridor(x, z)) {
    const dunes = (Math.sin(x * 0.028 + z * 0.015) * 4.5 + Math.cos(z * 0.036 - x * 0.012) * 3.2 + 2.8) * dFactor;
    h += dunes;
  }

  // Outer perimeter natural mountain rim beyond playable ±630m
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 620) {
    const t = Math.min(1, (edge - 620) / 140);
    h += t * t * 48 + Math.sin(x * 0.04) * Math.cos(z * 0.04) * 12 * t;
  }

  return Math.max(0, h);
}

// Combined drivable surface height (includes flyover deck if rider is close vertically & ramps)
export function getSurfaceHeight(x: number, z: number, currentY = 0): { height: number; onFlyover: boolean; onRamp: boolean } {
  let h = getTerrainHeight(x, z);
  let onFlyover = false;
  let onRamp = false;

  const flyH = getFlyoverHeight(x, z);
  if (flyH !== null) {
    // Allow getting onto the flyover from ramps or if already near/above deck
    if (flyH < 2.0 || currentY >= flyH - 2.6) {
      if (flyH > h) {
        h = flyH;
        onFlyover = true;
      }
    }
  }

  const rampH = getRampHeight(x, z);
  if (rampH !== null) {
    const base = onFlyover ? h : getTerrainHeight(x, z);
    const total = base + rampH;
    if (total > h - 0.5) {
      h = total;
      onRamp = true;
    }
  }

  return { height: h, onFlyover, onRamp };
}

export function getRegionAt(x: number, z: number): RegionId {
  if (z < -195 && Math.abs(x) < 175) return 'highway';
  if (x < -175 && z < -130) return 'mountain';
  if (x > 165 && z > 155) return 'desert';
  if (x > 175 && Math.abs(z) <= 170) return 'village';
  return 'city';
}

export const MISSIONS: MissionDef[] = [
  // FREE ROAM
  {
    id: 'freeroam_india',
    mode: 'freeroam',
    title: 'Explore Open India',
    region: 'city',
    subtitle: 'No limits · Stunts · Discovery',
    description: 'Ride seamlessly across Modern City, NH-44 Highway, Indian Village, Himalayan Pass, and Thar Desert. Earn coins from wheelies, drifts, jumps, and near-misses.',
    rewardCoins: 0,
    rewardXp: 0,
    difficulty: 'Easy',
    spawn: { x: 0, z: 68, heading: 0 },
  },

  // CAREER MODE (5 chapters spanning all regions)
  {
    id: 'career_1',
    mode: 'career',
    careerOrder: 1,
    title: '01. City Awakening',
    region: 'city',
    subtitle: 'Modern City checkpoints',
    description: 'Prove yourself on the bustling streets of Bazaar Chowk. Clear all 6 city checkpoints before time runs out.',
    timeLimitSec: 70,
    rewardCoins: 1800,
    rewardXp: 260,
    difficulty: 'Easy',
    spawn: { x: 0, z: 95, heading: 0 },
    checkpoints: [
      { x: 0, z: 20, radius: 11 },
      { x: 0, z: -75, radius: 11 },
      { x: -110, z: -110, radius: 12 },
      { x: -110, z: 40, radius: 12 },
      { x: -60, z: 110, radius: 12 },
      { x: 0, z: 95, radius: 12 },
    ],
  },
  {
    id: 'career_2',
    mode: 'career',
    careerOrder: 2,
    title: '02. Monsoon Bazaar Run',
    region: 'village',
    subtitle: 'City to Village express run',
    description: 'Deliver medical supplies from Modern City straight down the east road to the Village Temple Arch.',
    timeLimitSec: 65,
    rewardCoins: 2600,
    rewardXp: 360,
    difficulty: 'Easy',
    spawn: { x: 40, z: 0, heading: -Math.PI / 2 },
    checkpoints: [
      { x: 140, z: 0, radius: 12 },
      { x: 240, z: 0, radius: 12 },
      { x: 330, z: 0, radius: 12 },
      { x: 370, z: -38, radius: 13 },
    ],
  },
  {
    id: 'career_3',
    mode: 'career',
    careerOrder: 3,
    title: '03. NH-44 Velocity Run',
    region: 'highway',
    subtitle: 'High-speed expressway sprint',
    description: 'Open up the throttle north on NH-44 Highway and slice between trucks to reach Sher-e-Punjab Dhaba checkpoints.',
    timeLimitSec: 60,
    rewardCoins: 3800,
    rewardXp: 480,
    difficulty: 'Medium',
    spawn: { x: 6, z: -120, heading: 0 },
    checkpoints: [
      { x: 6, z: -240, radius: 12 },
      { x: 6, z: -360, radius: 12 },
      { x: 6, z: -490, radius: 12 },
      { x: -8, z: -560, radius: 13 },
      { x: -8, z: -330, radius: 13 },
    ],
  },
  {
    id: 'career_4',
    mode: 'career',
    careerOrder: 4,
    title: '04. Rohtang Ridge Climb',
    region: 'mountain',
    subtitle: 'Himalayan Pass & rock tunnel',
    description: 'Carve the sweeping corners of the Himalayan Pass and blast through the stone tunnel without crashing.',
    timeLimitSec: 85,
    rewardCoins: 5200,
    rewardXp: 650,
    difficulty: 'Hard',
    spawn: { x: -165, z: -170, heading: -Math.PI * 0.72 },
    checkpoints: [
      { x: -245, z: -235, radius: 13 },
      { x: -350, z: -195, radius: 14 },
      { x: -460, z: -320, radius: 14 },
      { x: -360, z: -320, radius: 14 },
      { x: -290, z: -415, radius: 14 },
    ],
  },
  {
    id: 'career_5',
    mode: 'career',
    careerOrder: 5,
    title: '05. Kings of the Thar',
    region: 'desert',
    subtitle: 'Desert Grand Finale',
    description: 'Beat the clock across the golden sand dunes and finish at the Jaisalmer Oasis Camp to become an Indian Road Legend.',
    timeLimitSec: 75,
    rewardCoins: 8500,
    rewardXp: 1100,
    difficulty: 'Pro',
    spawn: { x: 110, z: 110, heading: -Math.PI * 0.75 },
    checkpoints: [
      { x: 205, z: 205, radius: 13 },
      { x: 295, z: 295, radius: 14 },
      { x: 400, z: 260, radius: 15 },
      { x: 410, z: 390, radius: 15 },
      { x: 350, z: 340, radius: 15 },
    ],
  },

  // CITY RACING
  {
    id: 'city_race_1',
    mode: 'city_race',
    title: 'Bazaar Grand Prix',
    region: 'city',
    subtitle: '2 laps vs 4 AI racers',
    description: 'Sprint around the Modern City ring circuit including the MG Road Flyover against four aggressive street riders.',
    laps: 2,
    aiCount: 4,
    timeLimitSec: 180,
    rewardCoins: 4200,
    rewardXp: 520,
    difficulty: 'Medium',
    spawn: { x: -4, z: 100, heading: 0 },
    checkpoints: [
      { x: 0, z: 10, radius: 13 },
      { x: 0, z: -110, radius: 14 },
      { x: -110, z: -110, radius: 14 },
      { x: -110, z: 0, radius: 14 },
      { x: -110, z: 110, radius: 14 },
      { x: 0, z: 110, radius: 14 },
    ],
  },

  // HIGHWAY RACING
  {
    id: 'highway_race_1',
    mode: 'highway_race',
    title: 'NH-44 Midnight Cannonball',
    region: 'highway',
    subtitle: 'Top-speed pack race vs 4 AI',
    description: 'Draft past traffic and outrun four superbike rivals up and down the multi-lane national highway.',
    laps: 1,
    aiCount: 4,
    timeLimitSec: 160,
    rewardCoins: 5800,
    rewardXp: 680,
    difficulty: 'Hard',
    spawn: { x: 4, z: -80, heading: 0 },
    checkpoints: [
      { x: 6, z: -200, radius: 14 },
      { x: 6, z: -340, radius: 14 },
      { x: 6, z: -490, radius: 14 },
      { x: 0, z: -585, radius: 16 },
      { x: -8, z: -450, radius: 14 },
      { x: -8, z: -280, radius: 14 },
      { x: -6, z: -110, radius: 15 },
    ],
  },

  // STUNT CHALLENGES
  {
    id: 'stunt_1',
    mode: 'stunt',
    title: 'Flyover Stunt Jam',
    region: 'city',
    subtitle: 'Score 1,200 stunt pts in 90s',
    description: 'Hit jump ramps, hold high-speed wheelies, drift corners with Space, and chain near-misses to rack up combo points.',
    targetScore: 1200,
    timeLimitSec: 90,
    rewardCoins: 3500,
    rewardXp: 460,
    difficulty: 'Medium',
    spawn: { x: 18, z: -55, heading: 0 },
  },

  // DELIVERY MISSIONS
  {
    id: 'delivery_1',
    mode: 'delivery',
    title: 'Express Tiffin & Parts Run',
    region: 'city',
    subtitle: 'Pick up & complete 3 deliveries',
    description: 'Race hot tiffin parcels from Bazaar Chowk to city, village, and desert drop-off markers before they cool down.',
    timeLimitSec: 115,
    rewardCoins: 3900,
    rewardXp: 490,
    difficulty: 'Medium',
    spawn: { x: 0, z: 45, heading: 0 },
    pickup: { x: 0, z: -14, radius: 12, label: 'Pickup: Chowk Market' },
    dropoffs: [
      { x: 115, z: -110, radius: 13, label: 'Drop 1: North Tower' },
      { x: 318, z: 24, radius: 13, label: 'Drop 2: Village Haat' },
      { x: 250, z: 265, radius: 14, label: 'Drop 3: Dune Outpost' },
    ],
  },

  // TIME TRIALS
  {
    id: 'time_trial_1',
    mode: 'time_trial',
    title: 'Golden Triangle Time Trial',
    region: 'desert',
    subtitle: 'Beat the desert-city loop clock',
    description: 'Zero opponents, pure speed. Smash every checkpoint around the City–Village–Desert loop as fast as possible.',
    timeLimitSec: 78,
    rewardCoins: 4600,
    rewardXp: 580,
    difficulty: 'Hard',
    spawn: { x: 0, z: 60, heading: -Math.PI / 2 },
    checkpoints: [
      { x: 120, z: 0, radius: 13 },
      { x: 280, z: 0, radius: 13 },
      { x: 350, z: 160, radius: 14 },
      { x: 330, z: 325, radius: 15 },
      { x: 185, z: 185, radius: 14 },
      { x: 0, z: 95, radius: 14 },
    ],
  },

  // POLICE CHASE
  {
    id: 'police_1',
    mode: 'police_chase',
    title: 'Midnight Highway Pursuit',
    region: 'city',
    subtitle: 'Evade police interceptors & escape',
    description: 'Sirens are lit! Outrun pursuing police bikes and patrol cars for 60 seconds or reach the marked safehouse in the Himalayan foothills.',
    timeLimitSec: 65,
    rewardCoins: 5400,
    rewardXp: 700,
    difficulty: 'Hard',
    spawn: { x: 0, z: -20, heading: 0 },
    safeZone: { x: -355, z: -320, radius: 22, label: 'Mountain Tunnel Safehouse' },
  },

  // TRAFFIC CHALLENGE
  {
    id: 'traffic_1',
    mode: 'traffic_challenge',
    title: 'Near-Miss Rush Hour',
    region: 'highway',
    subtitle: 'Weave close past 15 vehicles',
    description: 'Tear through Indian autos, buses, trucks, and cars at over 75 km/h. Each close pass earns near-miss points and speed combo!',
    targetScore: 15,
    timeLimitSec: 90,
    rewardCoins: 3800,
    rewardXp: 480,
    difficulty: 'Medium',
    spawn: { x: 6, z: -135, heading: 0 },
  },

  // MULTIPLAYER RACING (Honest local BroadcastChannel sync + AI rivals)
  {
    id: 'multiplayer_1',
    mode: 'multiplayer',
    title: 'Rival Lobby: India Open',
    region: 'city',
    subtitle: 'Local browser sync + AI rivals',
    description: 'Race against AI rivals immediately—or open this app in another browser tab on the same device to race live head-to-head over BroadcastChannel. Online dedicated servers are not included.',
    laps: 2,
    aiCount: 3,
    timeLimitSec: 180,
    rewardCoins: 4800,
    rewardXp: 600,
    difficulty: 'Medium',
    spawn: { x: 0, z: 100, heading: 0 },
    checkpoints: [
      { x: 0, z: 0, radius: 13 },
      { x: 0, z: -115, radius: 14 },
      { x: 110, z: -115, radius: 14 },
      { x: 110, z: 0, radius: 14 },
      { x: 110, z: 110, radius: 14 },
      { x: 0, z: 110, radius: 14 },
    ],
  },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_ride', title: 'First Kickstart', description: 'Ride your first 1 km on Indian roads.', rewardCoins: 500, rewardXp: 100 },
  { id: 'speed_demon_200', title: 'Expressway Thunder', description: 'Reach 200 km/h on any motorcycle.', rewardCoins: 1500, rewardXp: 250 },
  { id: 'speed_demon_300', title: 'Hyperbike Legend', description: 'Break 300 km/h on a superbike.', rewardCoins: 5000, rewardXp: 600 },
  { id: 'stunt_10', title: 'Street Stuntman', description: 'Land 10 jumps, drifts, or wheelies.', rewardCoins: 1200, rewardXp: 200 },
  { id: 'near_miss_20', title: 'Traffic Surgeon', description: 'Rack up 20 close near-misses in traffic.', rewardCoins: 1800, rewardXp: 280 },
  { id: 'race_winner', title: 'Checkered Flag', description: 'Finish 1st in any City, Highway, or Rival race.', rewardCoins: 2000, rewardXp: 300 },
  { id: 'delivery_pro', title: 'Mumbai Dabbawala', description: 'Complete an Express Delivery mission.', rewardCoins: 1500, rewardXp: 250 },
  { id: 'police_escape', title: 'Ghost of the Night', description: 'Escape a Police Chase mission.', rewardCoins: 2500, rewardXp: 400 },
  { id: 'collector_5', title: 'Garage Enthusiast', description: 'Own 5 or more motorcycles in your garage.', rewardCoins: 3000, rewardXp: 450 },
  { id: 'career_master', title: 'King of All Roads', description: 'Complete all 5 Career Mode chapters.', rewardCoins: 10000, rewardXp: 1200 },
];
