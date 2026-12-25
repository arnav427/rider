export type RegionId = 'city' | 'village' | 'highway' | 'mountain' | 'desert';

export type BikeCategory =
  | 'Commuter'
  | 'Classic'
  | 'Sports'
  | 'Super'
  | 'Adventure'
  | 'Off-Road'
  | 'Scooter';

export type EngineType = 'single' | 'thumper' | 'twin' | 'inline4' | 'dirt' | 'cvt';

export type BodyStyle =
  | 'commuter'
  | 'classic'
  | 'cruiser'
  | 'sport'
  | 'naked'
  | 'super'
  | 'adventure'
  | 'dirt'
  | 'scooter';

export interface BikeSpec {
  id: string;
  name: string;
  brand: string;
  category: BikeCategory;
  bodyStyle: BodyStyle;
  engineType: EngineType;
  cc: number;
  price: number;
  unlockLevel: number;
  // Core performance stats (0-100 display, physics derived)
  topSpeedKmh: number;
  acceleration: number; // m/s^2 base
  handling: number; // 0.6 - 1.4 multiplier
  braking: number; // m/s^2
  weightKg: number;
  suspensionStiffness: number; // 0.6 - 1.4
  nitroPower: number; // 0.8 - 1.5
  defaultColor: string;
  defaultAccent: string;
  defaultRim: string;
  description: string;
}

export interface BikeUpgradeLevels {
  engine: number; // 1..5
  turbo: number; // 1..5
  handling: number; // 1..5
  brakes: number; // 1..5
  suspension: number; // 1..5
}

export interface BikeCustomization {
  primaryColor: string;
  accentColor: string;
  rimColor: string;
  headlightColor: string;
  exhaustFlameColor: string;
  underglowColor: string; // 'none' or hex
}

export type GameScreen =
  | 'title'
  | 'menu'
  | 'playing'
  | 'paused'
  | 'garage'
  | 'map'
  | 'missions'
  | 'settings'
  | 'profile'
  | 'results';

export type GameModeId =
  | 'freeroam'
  | 'career'
  | 'city_race'
  | 'highway_race'
  | 'stunt'
  | 'delivery'
  | 'time_trial'
  | 'police_chase'
  | 'traffic_challenge'
  | 'multiplayer';

export type WeatherType = 'clear' | 'haze' | 'rain' | 'fog';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type CameraMode = 0 | 1 | 2 | 3; // 0: Chase Near, 1: Chase Far, 2: First-Person, 3: Cinematic Side

export interface CheckpointDef {
  x: number;
  z: number;
  y?: number;
  radius?: number;
  label?: string;
}

export interface MissionDef {
  id: string;
  mode: GameModeId;
  title: string;
  region: RegionId;
  subtitle: string;
  description: string;
  targetScore?: number;
  timeLimitSec?: number;
  laps?: number;
  aiCount?: number;
  rewardCoins: number;
  rewardXp: number;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Pro';
  spawn: { x: number; z: number; heading: number };
  checkpoints?: CheckpointDef[];
  careerOrder?: number;
  pickup?: CheckpointDef;
  dropoffs?: CheckpointDef[];
  safeZone?: CheckpointDef;
}

export interface RegionInfo {
  id: RegionId;
  name: string;
  tagline: string;
  color: string;
  center: { x: number; z: number };
  radius: number;
  spawn: { x: number; z: number; heading: number };
  unlockLevel: number;
}

export interface LandmarkDef {
  id: string;
  name: string;
  region: RegionId;
  type: 'garage' | 'petrol' | 'dhaba' | 'market' | 'temple' | 'tunnel' | 'flyover' | 'oasis' | 'ramp';
  x: number;
  z: number;
  heading?: number;
}

export interface RampDef {
  x: number;
  z: number;
  heading: number;
  width: number;
  length: number;
  height: number;
  region: RegionId;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  rewardXp: number;
}

export interface PlayerStats {
  totalDistanceKm: number;
  topSpeedKmh: number;
  totalCoinsEarned: number;
  stuntsLanded: number;
  longestWheelieSec: number;
  longestJumpM: number;
  nearMisses: number;
  racesWon: number;
  deliveriesCompleted: number;
  policeEscapes: number;
  missionsCompleted: number;
  playtimeSec: number;
}

export interface GameSettings {
  quality: GraphicsQuality;
  weather: WeatherType;
  timeOfDay: number; // 0..24 hours
  autoDayNight: boolean;
  volume: number; // 0..1
  muted: boolean;
  showTouchControls: boolean;
  cameraMode: CameraMode;
  mph: boolean;
}

export interface SaveData {
  version: number;
  coins: number;
  xp: number;
  level: number;
  ownedBikes: string[];
  equippedBikeId: string;
  upgrades: Record<string, BikeUpgradeLevels>;
  customizations: Record<string, BikeCustomization>;
  unlockedRegions: RegionId[];
  completedMissions: Record<string, { bestScore: number; bestTimeSec: number; medal: 'bronze' | 'silver' | 'gold' }>;
  achievements: string[];
  stats: PlayerStats;
  settings: GameSettings;
}

export interface MultiplayerLobbyState {
  roomCode: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  trackId: string;
  connectedPeers: number;
}

export interface RaceResultSummary {
  won: boolean;
  mode: GameModeId;
  missionId: string;
  missionTitle: string;
  medal?: 'bronze' | 'silver' | 'gold';
  position?: number;
  totalRacers?: number;
  timeSec: number;
  score: number;
  coinsEarned: number;
  xpEarned: number;
  newAchievements: string[];
  reason: string;
  isNewBest?: boolean;
}

export interface RadarEntity {
  x: number;
  z: number;
  type: 'traffic' | 'police' | 'rival' | 'checkpoint' | 'petrol' | 'garage' | 'ramp' | 'delivery' | 'safezone';
  heading?: number;
  color?: string;
}

export interface HudSnapshot {
  speedKmh: number;
  rpmRatio: number; // 0..1
  gear: number; // 1..6 (0=N)
  nitro: number; // 0..100
  fuel: number; // 0..100
  health: number; // 0..100
  region: RegionId;
  regionName: string;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  mode: GameModeId;
  missionTitle: string;
  objectiveText: string;
  timerSec: number;
  score: number;
  targetScore: number;
  combo: number;
  lap: number;
  totalLaps: number;
  checkpointIdx: number;
  totalCheckpoints: number;
  position: number;
  totalRacers: number;
  wantedLevel: number; // 0..3
  escapeProgress: number; // 0..100
  activeStunt: string;
  activeStuntPoints: number;
  interactPrompt: string | null;
  bannerMessage: string | null;
  timeOfDayLabel: string;
  weather: WeatherType;
  isAirborne: boolean;
  isWheelie: boolean;
  isDrifting: boolean;
  isBraking: boolean;
  radarEntities: RadarEntity[];
  peersOnline: number;
}
