import { ArrowLeft, Check, Lock } from 'lucide-react';
import { useState } from 'react';
import {
  BIKE_CATEGORIES,
  BIKES,
  FLAME_SWATCHES,
  HEADLIGHT_SWATCHES,
  PAINT_SWATCHES,
  RIM_SWATCHES,
  UNDERGLOW_SWATCHES,
  computeEffectiveBikeStats,
  getDefaultCustomization,
  getUpgradeCost,
} from '../game/data/bikes';
import type { BikeCategory, BikeCustomization, BikeUpgradeLevels, SaveData } from '../game/types';

interface GaragePanelProps {
  save: SaveData;
  previewBikeId: string;
  onSelectPreview: (bikeId: string) => void;
  onBuyBike: (bikeId: string) => void;
  onEquipBike: (bikeId: string) => void;
  onUpgrade: (bikeId: string, stat: keyof BikeUpgradeLevels) => void;
  onCustomize: (bikeId: string, patch: Partial<BikeCustomization>) => void;
  onClose: () => void;
}

const UPGRADE_LABELS: Array<{ key: keyof BikeUpgradeLevels; label: string }> = [
  { key: 'engine', label: 'Engine' },
  { key: 'turbo', label: 'Turbo / Nitro' },
  { key: 'handling', label: 'Handling' },
  { key: 'brakes', label: 'Brakes' },
  { key: 'suspension', label: 'Suspension' },
];

export function GaragePanel({
  save,
  previewBikeId,
  onSelectPreview,
  onBuyBike,
  onEquipBike,
  onUpgrade,
  onCustomize,
  onClose,
}: GaragePanelProps) {
  const [cat, setCat] = useState<BikeCategory | 'All'>('All');
  const [tab, setTab] = useState<'bikes' | 'upgrades' | 'paint'>('bikes');

  const bike = BIKES.find((b) => b.id === previewBikeId) ?? BIKES[0];
  const owned = save.ownedBikes.includes(bike.id);
  const equipped = save.equippedBikeId === bike.id;
  const upgrades = save.upgrades[bike.id] ?? { engine: 1, turbo: 1, handling: 1, brakes: 1, suspension: 1 };
  const custom = save.customizations[bike.id] ?? getDefaultCustomization(bike);
  const eff = computeEffectiveBikeStats(bike, upgrades);
  const levelLocked = save.level < bike.unlockLevel && !owned;

  const filteredBikes = cat === 'All' ? BIKES : BIKES.filter((b) => b.category === cat);

  const statBar = (label: string, value: number, max: number, unit = '') => (
    <div className="space-y-1">
      <div className="flex justify-between text-[11px] text-slate-300">
        <span>{label}</span>
        <span className="font-telemetry text-white">
          {Math.round(value)}
          {unit}
        </span>
      </div>
      <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
        <div
          className="h-full bg-amber-400 transition-all duration-150"
          style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
        />
      </div>
    </div>
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-4">
      {/* Top Bar */}
      <div className="pointer-events-auto flex items-center justify-between gap-4">
        <button
          onClick={onClose}
          className="inline-flex items-center gap-2 bg-[#0b0f17]/92 border border-white/15 hover:border-amber-400/70 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="bg-[#0b0f17]/92 border border-white/10 rounded-lg px-4 py-2 flex items-center gap-3 text-sm">
          <span className="font-display font-semibold text-amber-400">Custom Garage</span>
          <span className="text-slate-600">·</span>
          <span className="font-telemetry text-white">₹{save.coins.toLocaleString()}</span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-300">Level {save.level}</span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-400">{save.ownedBikes.length}/{BIKES.length} Owned</span>
        </div>
      </div>

      {/* Center Drag Hint */}
      <div className="hidden md:flex justify-center">
        <div className="text-xs text-slate-300 bg-[#0b0f17]/75 px-3 py-1 rounded-md border border-white/10">
          Drag horizontally to rotate {bike.name}
        </div>
      </div>

      {/* Bottom Dock */}
      <div className="pointer-events-auto mx-auto w-full max-w-5xl bg-[#0b0f17]/94 border border-white/15 rounded-xl p-4 flex flex-col gap-3">
        {/* Header Row: Bike Info + Action + Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <div className="text-xs text-amber-400 font-medium">
              {bike.brand} · {bike.category} · {bike.cc}cc · {bike.weightKg}kg
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">{bike.name}</h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Tabs */}
            <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg">
              {(['bikes', 'upgrades', 'paint'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap ${
                    tab === t ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {/* Buy / Equip */}
            {owned ? (
              <button
                onClick={() => onEquipBike(bike.id)}
                disabled={equipped}
                className={`px-4 py-2 rounded-lg text-xs font-display font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  equipped
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                {equipped && <Check className="w-3.5 h-3.5" />}
                {equipped ? 'Equipped' : 'Equip Bike'}
              </button>
            ) : (
              <button
                onClick={() => onBuyBike(bike.id)}
                disabled={levelLocked || save.coins < bike.price}
                className={`px-4 py-2 rounded-lg text-xs font-display font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  levelLocked || save.coins < bike.price
                    ? 'bg-slate-800 text-slate-400 cursor-not-allowed'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                {levelLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" /> Level {bike.unlockLevel}
                  </>
                ) : (
                  <>Buy ₹{bike.price.toLocaleString()}</>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Tab Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Stats Column */}
          <div className="lg:col-span-3 space-y-2">
            {statBar('Top Speed', eff.topSpeedKmh, 390, ' km/h')}
            {statBar('Acceleration', eff.acceleration * 3.1, 100)}
            {statBar('Handling', eff.handling * 62, 100)}
            {statBar('Braking', eff.braking * 2.3, 100)}
            {statBar('Nitro Power', eff.nitroPower * 58, 100)}
          </div>

          {/* Interactive Tab Content */}
          <div className="lg:col-span-9">
            {tab === 'bikes' && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scroll">
                  {(['All', ...BIKE_CATEGORIES] as const).map((c) => (
                    <button
                      key={c}
                      onClick={() => setCat(c)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                        cat === c ? 'bg-white/15 text-amber-300' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2.5 overflow-x-auto pb-1 custom-scroll">
                  {filteredBikes.map((b) => {
                    const isSel = b.id === bike.id;
                    const isOwned = save.ownedBikes.includes(b.id);
                    return (
                      <button
                        key={b.id}
                        onClick={() => onSelectPreview(b.id)}
                        className={`shrink-0 w-44 text-left rounded-lg p-2.5 border transition-colors ${
                          isSel
                            ? 'bg-amber-500/15 border-amber-400'
                            : 'bg-slate-900/90 border-white/10 hover:border-white/30'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                          <span>{b.category}</span>
                          <span className="font-telemetry text-amber-300">
                            {isOwned ? 'OWNED' : `₹${b.price.toLocaleString()}`}
                          </span>
                        </div>
                        <div className="font-display text-sm font-semibold text-white truncate">{b.name}</div>
                        <div className="text-[11px] font-telemetry text-slate-400 mt-0.5">
                          {b.topSpeedKmh} km/h · {b.cc}cc
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'upgrades' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5">
                {UPGRADE_LABELS.map(({ key, label }) => {
                  const lvl = upgrades[key];
                  const isMax = lvl >= 5;
                  const cost = getUpgradeCost(lvl, bike.price);
                  const canBuy = owned && !isMax && save.coins >= cost;
                  return (
                    <div key={key} className="bg-slate-900/90 border border-white/10 rounded-lg p-2.5 flex flex-col gap-2">
                      <div className="text-xs font-semibold text-white">{label}</div>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <div key={n} className={`h-1.5 flex-1 rounded ${n <= lvl ? 'bg-amber-400' : 'bg-slate-700'}`} />
                        ))}
                      </div>
                      <button
                        onClick={() => onUpgrade(bike.id, key)}
                        disabled={!canBuy}
                        className={`w-full py-1.5 rounded text-[11px] font-semibold font-telemetry transition-colors ${
                          isMax
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : canBuy
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {isMax ? 'MAXED' : !owned ? 'Buy Bike First' : `₹${cost.toLocaleString()}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'paint' && (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-slate-400 mb-1.5">Primary Paint</div>
                  <div className="flex flex-wrap gap-1.5">
                    {PAINT_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        title={sw.name}
                        onClick={() => onCustomize(bike.id, { primaryColor: sw.hex })}
                        className={`w-6 h-6 rounded border ${custom.primaryColor === sw.hex ? 'border-white scale-110' : 'border-white/20'}`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 mb-1.5">Wheel Rims</div>
                  <div className="flex flex-wrap gap-1.5">
                    {RIM_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        title={sw.name}
                        onClick={() => onCustomize(bike.id, { rimColor: sw.hex })}
                        className={`w-6 h-6 rounded border ${custom.rimColor === sw.hex ? 'border-white scale-110' : 'border-white/20'}`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 mb-1.5">Headlight Tint</div>
                  <div className="flex flex-wrap gap-1.5">
                    {HEADLIGHT_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        title={sw.name}
                        onClick={() => onCustomize(bike.id, { headlightColor: sw.hex })}
                        className={`w-6 h-6 rounded border ${custom.headlightColor === sw.hex ? 'border-white scale-110' : 'border-white/20'}`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 mb-1.5">Exhaust Nitro Flame</div>
                  <div className="flex flex-wrap gap-1.5">
                    {FLAME_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        title={sw.name}
                        onClick={() => onCustomize(bike.id, { exhaustFlameColor: sw.hex })}
                        className={`w-6 h-6 rounded border ${custom.exhaustFlameColor === sw.hex ? 'border-white scale-110' : 'border-white/20'}`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 mb-1.5">Underglow</div>
                  <div className="flex flex-wrap gap-1.5">
                    {UNDERGLOW_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        title={sw.name}
                        onClick={() => onCustomize(bike.id, { underglowColor: sw.hex })}
                        className={`w-6 h-6 rounded border text-[9px] flex items-center justify-center ${
                          custom.underglowColor === sw.hex ? 'border-white scale-110' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: sw.hex === 'none' ? '#1e293b' : sw.hex }}
                      >
                        {sw.hex === 'none' ? '×' : ''}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
