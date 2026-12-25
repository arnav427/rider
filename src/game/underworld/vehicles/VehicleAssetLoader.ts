import { assetManager, type LoadedAssetRecord } from '../assetManager';
import type { VehicleModularConfig } from './VehicleConfiguration';
import { validateVehicleAsset, type VehicleValidationReport } from './VehicleAssetValidator';

export interface LoadedModularVehicleAsset {
  url: string;
  record: LoadedAssetRecord;
  report: VehicleValidationReport;
}

/**
 * Shared modular vehicle GLB loader built directly on top of the existing AssetManager.
 * Probes organized paths under `/assets/vehicles/...` and `/models/*.glb` without
 * creating duplicate loaders or claiming missing files exist.
 */
export class VehicleAssetLoader {
  public async loadForConfig(config: VehicleModularConfig): Promise<LoadedModularVehicleAsset | null> {
    for (const url of config.modelPaths) {
      const record = await assetManager.load(url, { silentMissing: true });
      if (record) {
        const report = validateVehicleAsset(record.scene, config.isTwoWheeler);
        return { url, record, report };
      }
    }
    return null;
  }
}

export const vehicleAssetLoader = new VehicleAssetLoader();
