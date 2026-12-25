import { createDefaultSave, loadSave, persistSave } from './storage';
import type { SaveData } from './types';

/**
 * Validated offline-first save manager with safe schema sanitization and JSON export/import.
 * Provides a clean CloudSyncAdapter seam for optional future account backends without
 * coupling single-player gameplay to external network services.
 */
export interface CloudSyncAdapter {
  isAvailable: () => boolean;
  pushSave: (data: SaveData) => Promise<void>;
  pullSave: () => Promise<SaveData | null>;
}

export function sanitizeSave(input: Partial<SaveData>): SaveData {
  const def = createDefaultSave();
  const safeNum = (val: unknown, fallback: number, min = 0, max = 999_999_999) => {
    const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
    return Math.max(min, Math.min(max, n));
  };

  return {
    ...def,
    ...input,
    version: 2,
    cash: Math.round(safeNum(input.cash, def.cash, 0, 999_999_999)),
    reputation: Math.round(safeNum(input.reputation, def.reputation, 0, 999_999)),
    armour: Math.round(safeNum(input.armour, def.armour ?? 100, 0, 100)),
    garageLevel: Math.round(safeNum(input.garageLevel, def.garageLevel, 1, 4)),
    crewCount: Math.round(safeNum(input.crewCount, def.crewCount ?? 0, 0, 5)),
    ownedOutfits: Array.isArray(input.ownedOutfits) ? Array.from(new Set(input.ownedOutfits)) : def.ownedOutfits,
    ownedVehicles: Array.isArray(input.ownedVehicles) ? Array.from(new Set(input.ownedVehicles)) : def.ownedVehicles,
    ownedProperties: Array.isArray(input.ownedProperties) ? Array.from(new Set(input.ownedProperties)) : def.ownedProperties,
    completedMissions: Array.isArray(input.completedMissions) ? Array.from(new Set(input.completedMissions)) : [],
    claimedAchievements: Array.isArray(input.claimedAchievements) ? Array.from(new Set(input.claimedAchievements)) : [],
    weaponUpgrades:
      input.weaponUpgrades && typeof input.weaponUpgrades === 'object' ? input.weaponUpgrades : {},
    vehicleColors:
      input.vehicleColors && typeof input.vehicleColors === 'object' ? input.vehicleColors : {},
    savedVehiclePositions:
      input.savedVehiclePositions && typeof input.savedVehiclePositions === 'object' ? input.savedVehiclePositions : {},
    stats: {
      vehiclesStolen: Math.max(0, safeNum(input.stats?.vehiclesStolen, 0)),
      missionsDone: Math.max(0, safeNum(input.stats?.missionsDone, 0)),
      escapes: Math.max(0, safeNum(input.stats?.escapes, 0)),
      knockouts: Math.max(0, safeNum(input.stats?.knockouts, 0)),
      distanceKm: Math.max(0, safeNum(input.stats?.distanceKm, 0)),
      topSpeedKmh: Math.max(0, safeNum(input.stats?.topSpeedKmh, 0, 0, 600)),
    },
    settings: { ...def.settings, ...(input.settings || {}) },
  };
}

export function loadValidatedSave(): SaveData {
  return sanitizeSave(loadSave());
}

export function saveValidated(data: SaveData): void {
  persistSave(sanitizeSave(data));
}

export function exportSaveJson(data: SaveData): string {
  return JSON.stringify(sanitizeSave(data), null, 2);
}

export function importSaveJson(raw: string): SaveData | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (!parsed || typeof parsed !== 'object') return null;
    return sanitizeSave(parsed);
  } catch {
    return null;
  }
}
