import type { SaveData } from './types';

const STORAGE_KEY = 'indian_underworld_open_world_v1';

export function createDefaultSave(): SaveData {
  const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  return {
    version: 1,
    cash: 12500,
    reputation: 0,
    characterId: 'arjun_malhotra',
    equippedOutfitId: 'street_default',
    ownedOutfits: ['street_default'],
    ownedVehicles: ['vayu_super', 'fortuner_suv', 'bullet_350', 'ninja_zx10r', 'city_sedan'],
    vehicleColors: {},
    ownedProperties: ['prop_safehouse'],
    garageLevel: 1,
    savedVehiclePositions: {},
    completedMissions: [],
    armour: 100,
    equippedWeaponId: 'pistol',
    crewCount: 0,
    claimedAchievements: [],
    weaponUpgrades: {},
    stats: {
      vehiclesStolen: 0,
      missionsDone: 0,
      escapes: 0,
      knockouts: 0,
      distanceKm: 0,
      topSpeedKmh: 0,
    },
    settings: {
      quality: 'high',
      timeOfDay: 16.4,
      autoDayNight: true,
      weather: 'clear',
      volume: 0.65,
      muted: false,
      showTouchControls: isTouch,
      cameraMode: 0,
      cameraSensitivity: 1.0,
      mouseSensitivity: 1.0,
      steeringSensitivity: 1.0,
      cameraDistance: 1.0,
      cameraHeight: 1.0,
      cameraSmoothing: 1.0,
      invertY: false,
      autoFollow: true,
      controllerLayout: 'standard',
    },
  };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const def = createDefaultSave();
    return {
      ...def,
      ...parsed,
      ownedOutfits: Array.isArray(parsed.ownedOutfits) ? parsed.ownedOutfits : def.ownedOutfits,
      ownedVehicles: Array.isArray(parsed.ownedVehicles) ? parsed.ownedVehicles : def.ownedVehicles,
      vehicleColors: parsed.vehicleColors || {},
      ownedProperties: Array.isArray(parsed.ownedProperties) ? parsed.ownedProperties : def.ownedProperties,
      savedVehiclePositions: parsed.savedVehiclePositions && typeof parsed.savedVehiclePositions === 'object' ? parsed.savedVehiclePositions : {},
      completedMissions: Array.isArray(parsed.completedMissions) ? parsed.completedMissions : [],
      stats: { ...def.stats, ...(parsed.stats || {}) },
      settings: { ...def.settings, ...(parsed.settings || {}) },
    };
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage quota errors
  }
}
