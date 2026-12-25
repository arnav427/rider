export type VehicleCategory =
  | 'Motorcycle'
  | 'Scooter'
  | 'Sports Bike'
  | 'Car'
  | 'SUV'
  | 'Supercar'
  | 'Truck'
  | 'Bus'
  | 'Auto-Rickshaw'
  | 'Tractor'
  | 'JCB'
  | 'Police Vehicle'
  | 'Army Vehicle'
  | 'Helicopter'
  | 'Airplane';

export interface VehicleDef {
  id: string;
  name: string;
  category: VehicleCategory;
  price: number;
  topSpeedKmh: number;
  acceleration: number;
  handling: number;
  braking: number;
  maxHealth: number;
  seats: number;
  defaultColor: string;
  secondaryColor: string;
  engineStyle: 'bike' | 'scooter' | 'sport' | 'car' | 'suv' | 'super' | 'heavy' | 'auto' | 'tractor' | 'heli' | 'plane';
  description: string;
}

export interface CharacterDef {
  id: string;
  name: string;
  nickname: string;
  bio: string;
  skinColor: string;
  hairColor: string;
  defaultShirt: string;
  defaultPants: string;
  bonusLabel: string;
  speedBonus: number;
  healthBonus: number;
  meleeBonus: number;
  portraitUrl?: string;
}

export interface OutfitDef {
  id: string;
  name: string;
  price: number;
  shirtColor: string;
  pantsColor: string;
  accentColor: string;
  hasCap?: boolean;
  description: string;
}

export interface PropertyDef {
  id: string;
  name: string;
  district: string;
  price: number;
  incomePerMin: number;
  x: number;
  z: number;
  description: string;
}

export type MissionKind =
  | 'delivery'
  | 'race'
  | 'gang_rivalry'
  | 'recovery'
  | 'escape'
  | 'driving'
  | 'robbery'
  | 'exploration';

export interface CheckpointPt {
  x: number;
  z: number;
  radius?: number;
  label?: string;
}

export interface MissionDef {
  id: string;
  kind: MissionKind;
  title: string;
  district: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Pro';
  description: string;
  rewardCash: number;
  rewardRep: number;
  timeLimitSec: number;
  wantedOnStart?: number;
  targetCount?: number;
  spawnPos?: { x: number; z: number; heading: number };
  spawnVehicleId?: string;
  checkpoints: CheckpointPt[];
}

export type NpcRole = 'pedestrian' | 'shopkeeper' | 'guard' | 'police' | 'army' | 'gang' | 'motorcyclist' | 'driver';

export type LandmarkType =
  | 'police'
  | 'hospital'
  | 'mall'
  | 'garage'
  | 'petrol'
  | 'dhaba'
  | 'safehouse'
  | 'parking'
  | 'market'
  | 'village'
  | 'gang_yard'
  | 'bank'
  | 'mansion'
  | 'military'
  | 'airport'
  | 'industrial'
  | 'toll';

export interface LandmarkDef {
  id: string;
  name: string;
  type: LandmarkType;
  x: number;
  z: number;
  color: string;
}

export type UiScreen =
  | 'title'
  | 'characters'
  | 'playing'
  | 'paused'
  | 'garage'
  | 'outfits'
  | 'properties'
  | 'missions'
  | 'weapons'
  | 'profile'
  | 'map'
  | 'settings';

export type CameraMode = 0 | 1 | 2 | 3 | 4; // 0: Third-person, 1: Close TP, 2: First-person, 3: Cinematic, 4: Vehicle Rear

export interface GameSettings {
  quality: 'low' | 'medium' | 'high' | 'ultra';
  timeOfDay: number;
  autoDayNight: boolean;
  weather: 'clear' | 'haze' | 'rain' | 'fog';
  volume: number;
  muted: boolean;
  showTouchControls: boolean;
  cameraMode: CameraMode;
  cameraSensitivity: number;
  mouseSensitivity: number;
  steeringSensitivity: number;
  cameraDistance: number;
  cameraHeight: number;
  cameraSmoothing: number;
  invertY: boolean;
  autoFollow: boolean;
  controllerLayout: 'standard' | 'lefty';
}

export interface SaveData {
  version: number;
  cash: number;
  reputation: number;
  characterId: string;
  equippedOutfitId: string;
  ownedOutfits: string[];
  ownedVehicles: string[];
  vehicleColors: Record<string, string>;
  ownedProperties: string[];
  garageLevel: number; // 1..4
  savedVehiclePositions: Record<string, { x: number; y: number; z: number; heading: number }>;
  completedMissions: string[];
  stats: {
    vehiclesStolen: number;
    missionsDone: number;
    escapes: number;
    knockouts: number;
    distanceKm: number;
    topSpeedKmh: number;
  };
  armour?: number;
  equippedWeaponId?: WeaponId;
  crewCount?: number;
  claimedAchievements?: string[];
  weaponUpgrades?: Partial<Record<WeaponId, number>>;
  settings: GameSettings;
}

export type WeaponId =
  | 'fists'
  | 'pistol'
  | 'revolver'
  | 'shotgun'
  | 'smg'
  | 'assault_rifle'
  | 'sniper_rifle'
  | 'rpg'
  | 'grenade'
  | 'sticky_bomb';

export type WeaponKind = 'none' | 'handgun' | 'rifle' | 'heavy' | 'throwable';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  kind: WeaponKind;
  damage: number;
  fireRateSec: number;
  automatic: boolean;
  magSize: number;
  maxReserve: number;
  reloadSec: number;
  range: number;
  spread: number;
  pellets: number;
  blastRadius?: number;
  color: string;
  keySlot: string;
  description: string;
}

export interface WeaponSlotHud {
  id: WeaponId;
  name: string;
  shortName: string;
  kind: WeaponKind;
  mag: number;
  magSize: number;
  reserve: number;
  keySlot: string;
  color: string;
}

export type PoliceAlertState = 'clear' | 'investigating' | 'pursuit' | 'searching';

export interface RadarDot {
  x: number;
  z: number;
  type: 'vehicle' | 'npc' | 'police' | 'gang' | 'mission' | 'pickup' | 'landmark' | 'helicopter' | 'army' | 'roadblock';
  color: string;
  label?: string;
}

export interface HudState {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  health: number;
  maxHealth: number;
  armour: number;
  maxArmour: number;
  stamina: number;
  cash: number;
  reputation: number;
  wantedLevel: number; // 0..5
  wantedCooldownPct: number; // 0..100 escape progress
  policeChasing: boolean;
  policeState: PoliceAlertState;
  policeUnitsActive: number;
  helicoptersActive: number;
  armyActive: boolean;
  equippedWeaponId: WeaponId;
  weaponName: string;
  weaponKind: WeaponKind;
  ammoInMag: number;
  ammoReserve: number;
  isReloading: boolean;
  reloadPct: number;
  isAiming: boolean;
  weaponWheelOpen: boolean;
  stickyCount: number;
  hitMarker: boolean;
  weapons: WeaponSlotHud[];
  inVehicle: boolean;
  isAircraft: boolean;
  engineOn: boolean;
  altitudeM: number;
  introActive: boolean;
  garageDoorOpen: boolean;
  vehicleName: string;
  vehicleCategory: VehicleCategory | '';
  vehicleHealthPct: number;
  speedKmh: number;
  gear: number;
  headlightsOn: boolean;
  districtName: string;
  timeClock: string;
  weather: 'clear' | 'haze' | 'rain' | 'fog';
  isCrouching: boolean;
  activeMissionTitle: string | null;
  activeMissionObj: string | null;
  activeMissionTimer: number;
  missionProgressText: string | null;
  interactPrompt: string | null;
  notification: string | null;
  npcSpeech: string | null;
  radarDots: RadarDot[];
  activeNpcsCount: number;
  nearbyVehicleId: string | null;
  nearbyVehicleParked: boolean;
  cameraMode: CameraMode;
  cameraModeLabel: string;
  resultBanner: {
    won: boolean;
    title: string;
    reason: string;
    cash: number;
    rep: number;
  } | null;
  /** Temporary debug label showing the active protagonist animation state. */
  debugAnimLabel?: string;
  /** Strict 5-minute-per-star pursuit countdown remaining seconds. */
  pursuitTimerSec?: number;
  pursuitMaxSec?: number;
  policeNearestDistM?: number | null;
  policeOfficersActive?: number;
  vehicleDamagePct?: number;
  vehicleDamageTier?: string;
}
