import { ArrowLeft, Check, Download, Navigation, Play, RotateCcw, Search, Shield, Trophy, Upload, Users, Zap } from 'lucide-react';
import { useState } from 'react';
import { ACHIEVEMENTS } from '../../game/underworld/achievementSystem';
import {
  CHARACTERS,
  LANDMARKS,
  MISSIONS,
  OUTFITS,
  PROPERTIES,
  VEHICLES,
  VEHICLE_PAINT_COLORS,
  WEAPONS,
} from '../../game/underworld/catalog';
import { CREW_RECRUIT_COST, TERRITORIES, getGangRankProgress } from '../../game/underworld/progressionSystem';
import { exportSaveJson, importSaveJson } from '../../game/underworld/saveManager';
import type { GameSettings, HudState, MissionDef, SaveData, VehicleCategory, WeaponId } from '../../game/underworld/types';

function ModalFrame({ title, subtitle, cash, onClose, children }: { title: string; subtitle: string; cash?: number; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 bg-[#080b10]/94 flex flex-col p-4 sm:p-6 overflow-y-auto custom-scroll">
      <div className="max-w-5xl w-full mx-auto space-y-5 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <button onClick={onClose} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-400 text-sm text-white">
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <div>
              <h2 className="font-display text-2xl font-bold text-white">{title}</h2>
              <p className="text-xs text-slate-400">{subtitle}</p>
            </div>
          </div>
          {cash !== undefined && (
            <div className="font-telemetry text-lg font-bold text-emerald-400">₹{cash.toLocaleString()}</div>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

export function CharacterSelectModal({ save, onSelect, onStart, onClose }: { save: SaveData; onSelect: (id: string) => void; onStart: () => void; onClose: () => void }) {
  return (
    <ModalFrame title="Select Your Protagonist" subtitle="Each underworld character has unique speed, toughness, and combat traits." onClose={onClose}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {CHARACTERS.map((c) => {
          const active = save.characterId === c.id;
          return (
            <button
              key={c.id}
              onClick={() => onSelect(c.id)}
              className={`text-left rounded-xl p-4 border transition-colors ${active ? 'bg-amber-500/15 border-amber-400' : 'bg-[#0d131d] border-white/10 hover:border-white/30'}`}
            >
              {c.portraitUrl ? (
                <div className="w-16 h-16 rounded-lg mb-3 border border-white/20 overflow-hidden bg-slate-900">
                  <img
                    src={c.portraitUrl}
                    alt={c.name}
                    className="w-full h-full object-cover scale-[2.6]"
                    style={{ objectPosition: '84% 18%' }}
                  />
                </div>
              ) : (
                <div className="w-12 h-12 rounded-lg mb-3 border border-white/15 flex items-center justify-center font-display text-xl font-bold text-white" style={{ backgroundColor: c.defaultShirt }}>
                  {c.name.slice(0, 1)}
                </div>
              )}
              <div className="font-display text-lg font-bold text-white">{c.name}</div>
              <div className="text-xs text-amber-400 font-medium">{c.nickname}</div>
              <p className="text-xs text-slate-400 mt-2">{c.bio}</p>
              <div className="text-[11px] font-telemetry text-emerald-300 mt-3">{c.bonusLabel}</div>
            </button>
          );
        })}
      </div>
      <div className="flex justify-end">
        <button onClick={onStart} className="px-7 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-base font-bold inline-flex items-center gap-2">
          <Play className="w-4 h-4 fill-current" />
          Enter City
        </button>
      </div>
    </ModalFrame>
  );
}

export function GarageModal({
  save,
  onBuy,
  onSpawn,
  onPaint,
  onUpgradeGarage,
  onClose,
}: {
  save: SaveData;
  onBuy: (id: string) => void;
  onSpawn: (id: string) => void;
  onPaint: (id: string, hex: string) => void;
  onUpgradeGarage: () => void;
  onClose: () => void;
}) {
  const [cat, setCat] = useState<VehicleCategory | 'All'>('All');
  const [query, setQuery] = useState('');
  const cats: Array<VehicleCategory | 'All'> = [
    'All',
    'Motorcycle',
    'Scooter',
    'Sports Bike',
    'Auto-Rickshaw',
    'Car',
    'SUV',
    'Supercar',
    'Truck',
    'Bus',
    'Tractor',
    'JCB',
    'Police Vehicle',
    'Army Vehicle',
    'Helicopter',
    'Airplane',
  ];
  const q = query.trim().toLowerCase();
  const list = VEHICLES.filter((v) => {
    const matchCat = cat === 'All' || v.category === cat;
    const matchQuery = !q || v.name.toLowerCase().includes(q) || v.category.toLowerCase().includes(q) || v.description.toLowerCase().includes(q);
    return matchCat && matchQuery;
  });
  const upCost = save.garageLevel * 6000;

  const statBar = (label: string, pct: number, barClass: string) => (
    <div className="flex items-center gap-2 text-[10px]">
      <span className="w-11 text-slate-400">{label}</span>
      <div className="h-1.5 flex-1 bg-slate-800 rounded overflow-hidden">
        <div className={`h-full ${barClass}`} style={{ width: `${Math.max(8, Math.min(100, pct))}%` }} />
      </div>
    </div>
  );

  return (
    <ModalFrame
      title="Metro Custom Garage"
      subtitle={`Garage Level ${save.garageLevel}/4 · ${VEHICLES.length} vehicles available · ${save.ownedVehicles.length} owned.`}
      cash={save.cash}
      onClose={onClose}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0d131d] border border-white/10 rounded-xl p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bikes, cars, helicopters, trucks..."
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />
        </div>
        <div className="text-xs text-slate-300">
          Garage Lv.<span className="text-amber-400 font-bold">{save.garageLevel}</span>/4
        </div>
        <button
          disabled={save.garageLevel >= 4 || save.cash < upCost}
          onClick={onUpgradeGarage}
          className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 disabled:bg-slate-800 disabled:text-slate-500"
        >
          {save.garageLevel >= 4 ? 'Max Level' : `Upgrade Garage (₹${upCost.toLocaleString()})`}
        </button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1 custom-scroll">
        {cats.map((c) => (
          <button
            key={c}
            onClick={() => setCat(c)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${cat === c ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}
          >
            {c}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="bg-[#0d131d] border border-white/10 rounded-xl p-8 text-center text-sm text-slate-400">
          No vehicles match “{query}”. Try another category or clear your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {list.map((v) => {
            const owned = save.ownedVehicles.includes(v.id);
            const color = save.vehicleColors[v.id] || v.defaultColor;
            return (
              <div key={v.id} className="bg-[#0d131d] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="text-amber-400 font-medium">{v.category}</span>
                    <span className="font-telemetry">{v.topSpeedKmh} km/h</span>
                  </div>
                  <div className="font-display text-lg font-bold text-white mt-0.5">{v.name}</div>
                  <p className="text-xs text-slate-400 mt-1">{v.description}</p>
                  <div className="space-y-1 mt-3">
                    {statBar('Speed', (v.topSpeedKmh / 350) * 100, 'bg-amber-400')}
                    {statBar('Accel', (v.acceleration / 20) * 100, 'bg-emerald-400')}
                    {statBar('Handl.', (v.handling / 4) * 100, 'bg-sky-400')}
                    {statBar('Armor', (v.maxHealth / 400) * 100, 'bg-rose-400')}
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {VEHICLE_PAINT_COLORS.map((hex) => (
                      <button
                        key={hex}
                        onClick={() => onPaint(v.id, hex)}
                        aria-label={`Paint ${v.name} ${hex}`}
                        className={`w-5 h-5 rounded border ${color === hex ? 'border-white scale-110' : 'border-white/20'}`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
                <div className="flex gap-2 pt-2 border-t border-white/10">
                  {owned ? (
                    <button onClick={() => onSpawn(v.id)} className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xs font-bold">
                      Deliver to Street
                    </button>
                  ) : (
                    <button
                      disabled={save.cash < v.price}
                      onClick={() => onBuy(v.id)}
                      className="flex-1 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-xs font-bold disabled:bg-slate-800 disabled:text-slate-500"
                    >
                      Buy ₹{v.price.toLocaleString()}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ModalFrame>
  );
}

export function OutfitsModal({ save, onBuy, onEquip, onClose }: { save: SaveData; onBuy: (id: string) => void; onEquip: (id: string) => void; onClose: () => void }) {
  return (
    <ModalFrame title="Saffron Mall — Outfits & Appearance" subtitle="Change your character’s clothes, colors, and headgear live in the 3D world." cash={save.cash} onClose={onClose}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {OUTFITS.map((o) => {
          const owned = save.ownedOutfits.includes(o.id);
          const equipped = save.equippedOutfitId === o.id;
          return (
            <div key={o.id} className="bg-[#0d131d] border border-white/10 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg border border-white/20" style={{ backgroundColor: o.shirtColor }} />
                <div>
                  <div className="font-display text-base font-bold text-white">{o.name}</div>
                  <div className="text-xs text-slate-400">{o.hasCap ? 'Includes Headgear' : 'Classic Look'}</div>
                </div>
              </div>
              <p className="text-xs text-slate-400">{o.description}</p>
              {owned ? (
                <button
                  disabled={equipped}
                  onClick={() => onEquip(o.id)}
                  className={`w-full py-2 rounded-lg text-xs font-display font-bold inline-flex items-center justify-center gap-1.5 ${
                    equipped ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'bg-amber-500 text-slate-950'
                  }`}
                >
                  {equipped && <Check className="w-3.5 h-3.5" />}
                  {equipped ? 'Equipped' : 'Wear Outfit'}
                </button>
              ) : (
                <button
                  disabled={save.cash < o.price}
                  onClick={() => onBuy(o.id)}
                  className="w-full py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-display font-bold disabled:bg-slate-800 disabled:text-slate-500"
                >
                  Buy ₹{o.price.toLocaleString()}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </ModalFrame>
  );
}

export function PropertiesModal({ save, onBuy, onTravel, onClose }: { save: SaveData; onBuy: (id: string) => void; onTravel: (x: number, z: number) => void; onClose: () => void }) {
  return (
    <ModalFrame title="Properties & Safehouses" subtitle="Owned properties generate automatic passive income every minute." cash={save.cash} onClose={onClose}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PROPERTIES.map((p) => {
          const owned = save.ownedProperties.includes(p.id);
          return (
            <div key={p.id} className="bg-[#0d131d] border border-white/10 rounded-xl p-4 space-y-2.5">
              <div className="flex justify-between text-xs">
                <span className="text-amber-400">{p.district}</span>
                <span className="font-telemetry text-emerald-400">+₹{p.incomePerMin}/min</span>
              </div>
              <div className="font-display text-lg font-bold text-white">{p.name}</div>
              <p className="text-xs text-slate-400">{p.description}</p>
              <div className="flex gap-2 pt-2">
                {owned ? (
                  <button onClick={() => onTravel(p.x, p.z + 12)} className="flex-1 py-2 rounded-lg bg-sky-500 text-slate-950 font-display text-xs font-bold">
                    Fast Travel Here
                  </button>
                ) : (
                  <button
                    disabled={save.cash < p.price}
                    onClick={() => onBuy(p.id)}
                    className="flex-1 py-2 rounded-lg bg-amber-500 text-slate-950 font-display text-xs font-bold disabled:bg-slate-800 disabled:text-slate-500"
                  >
                    Purchase ₹{p.price.toLocaleString()}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </ModalFrame>
  );
}

export function MissionsModal({ save, activeTitle, onStart, onCancel, onClose }: { save: SaveData; activeTitle: string | null; onStart: (m: MissionDef) => void; onCancel: () => void; onClose: () => void }) {
  return (
    <ModalFrame title="Underworld Missions" subtitle="Delivery, Racing, Gang Rivalry, Vehicle Recovery, Escape, Driving, Heist & Exploration." cash={save.cash} onClose={onClose}>
      {activeTitle && (
        <div className="bg-amber-500/10 border border-amber-400/50 rounded-xl p-3 flex items-center justify-between text-xs">
          <span className="text-amber-200">Active Mission: <strong>{activeTitle}</strong></span>
          <button onClick={onCancel} className="px-3 py-1 rounded bg-red-600 text-white font-semibold">Cancel</button>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {MISSIONS.map((m) => {
          const done = save.completedMissions.includes(m.id);
          return (
            <div key={m.id} className="bg-[#0d131d] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex justify-between text-xs text-slate-400">
                  <span className="text-amber-400 font-medium capitalize">{m.kind.replace('_', ' ')} · {m.difficulty}</span>
                  {done && <span className="text-emerald-400 font-semibold">Completed</span>}
                </div>
                <div className="font-display text-lg font-bold text-white mt-0.5">{m.title}</div>
                <p className="text-xs text-slate-400 mt-1">{m.description}</p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <div className="text-xs font-telemetry text-emerald-400">₹{m.rewardCash.toLocaleString()} · +{m.rewardRep} REP</div>
                <button onClick={() => onStart(m)} className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xs font-bold inline-flex items-center gap-1">
                  <Play className="w-3.5 h-3.5" /> Start
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ModalFrame>
  );
}

export function MapModal({ hud, onTravel, onClose }: { hud: HudState; onTravel: (x: number, z: number) => void; onClose: () => void }) {
  const size = 480;
  const span = 400;
  const toSvg = (x: number, z: number) => ({
    x: ((x + span / 2) / span) * size,
    y: ((z + span / 2) / span) * size,
  });
  const s = size / span;
  const p = toSvg(hud.playerX, hud.playerZ);

  return (
    <ModalFrame title="World Map & Fast Travel" subtitle="Raven City v3 (360 × 360 m) enclosed by the perimeter wire net." onClose={onClose}>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-[#0c111a] border border-white/15 rounded-xl p-3 flex justify-center">
          <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[460px] aspect-square bg-[#0b1220] rounded-lg">
            {/* Perimeter Wire Net */}
            <rect x={toSvg(-180, -180).x} y={toSvg(-180, -180).y} width={360 * s} height={360 * s} fill="#141c24" stroke="#ef4444" strokeWidth="2.5" strokeDasharray="6 4" rx="2" />
            {/* Key Zone Patches from raven_city_v3_zones.json */}
            <rect x={toSvg(-162, 73).x} y={toSvg(-162, 73).y} width={100 * s} height={66 * s} fill="#92400e" fillOpacity="0.48" rx="3" />
            <rect x={toSvg(6, -50).x} y={toSvg(6, -50).y} width={44 * s} height={100 * s} fill="#334155" fillOpacity="0.7" rx="3" />
            <rect x={toSvg(118, -162).x} y={toSvg(118, -162).y} width={44 * s} height={100 * s} fill="#7c2d12" fillOpacity="0.45" rx="3" />
            <rect x={toSvg(-50, -106).x} y={toSvg(-50, -106).y} width={44 * s} height={44 * s} fill="#166534" fillOpacity="0.55" rx="3" />
            <rect x={toSvg(-106, 6).x} y={toSvg(-106, 6).y} width={44 * s} height={44 * s} fill="#166534" fillOpacity="0.55" rx="3" />
            <rect x={toSvg(6, 62).x} y={toSvg(6, 62).y} width={44 * s} height={44 * s} fill="#166534" fillOpacity="0.55" rx="3" />
            <rect x={toSvg(118, -50).x} y={toSvg(118, -50).y} width={44 * s} height={44 * s} fill="#0c4a6e" fillOpacity="0.55" rx="3" />
            <rect x={toSvg(62, 6).x} y={toSvg(62, 6).y} width={44 * s} height={44 * s} fill="#0c4a6e" fillOpacity="0.55" rx="3" />
            {/* Exact 12 m Road Grid */}
            <g stroke="#64748b" strokeLinecap="round" strokeWidth={11 * s}>
              {[-168, -112, -56, 0, 56, 168].map((z) => (
                <line key={`ew_${z}`} x1={toSvg(-168, z).x} y1={toSvg(-168, z).y} x2={toSvg(168, z).x} y2={toSvg(168, z).y} />
              ))}
              <line x1={toSvg(-56, 112).x} y1={toSvg(-56, 112).y} x2={toSvg(168, 112).x} y2={toSvg(168, 112).y} />
              {[-168, -56, 0, 56, 112, 168].map((x) => (
                <line key={`ns_${x}`} x1={toSvg(x, -168).x} y1={toSvg(x, -168).y} x2={toSvg(x, 168).x} y2={toSvg(x, 168).y} />
              ))}
              <line x1={toSvg(-112, -168).x} y1={toSvg(-112, -168).y} x2={toSvg(-112, 56).x} y2={toSvg(-112, 56).y} />
            </g>
            {/* South City Gate */}
            <line x1={toSvg(-7, 180).x} y1={toSvg(-7, 180).y} x2={toSvg(7, 180).x} y2={toSvg(7, 180).y} stroke="#fbbf24" strokeWidth={4} />
            {LANDMARKS.map((lm) => {
              const lp = toSvg(lm.x, lm.z);
              return (
                <g key={lm.id} className="cursor-pointer" onClick={() => onTravel(lm.x, lm.z + 6)}>
                  <circle cx={lp.x} cy={lp.y} r={5.5} fill={lm.color} stroke="#080b10" strokeWidth={1.5} />
                  <text x={lp.x} y={lp.y - 8} textAnchor="middle" fill="#e2e8f0" fontSize="9" fontWeight="600">
                    {lm.name.split(' ')[0]}
                  </text>
                </g>
              );
            })}
            <circle cx={p.x} cy={p.y} r={5.5} fill="#ffffff" stroke="#f59e0b" strokeWidth={2} />
          </svg>
        </div>
        <div className="lg:col-span-5 space-y-2 max-h-[460px] overflow-y-auto custom-scroll pr-1">
          {LANDMARKS.map((lm) => (
            <button
              key={lm.id}
              onClick={() => onTravel(lm.x, lm.z + 14)}
              className="w-full text-left bg-[#0d131d] border border-white/10 hover:border-amber-400 rounded-lg px-3.5 py-2.5 flex items-center justify-between"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: lm.color }} />
                <span className="text-sm font-medium text-white">{lm.name}</span>
              </div>
              <Navigation className="w-3.5 h-3.5 text-amber-400" />
            </button>
          ))}
        </div>
      </div>
    </ModalFrame>
  );
}

export function SettingsModal({ settings, onChange, onReset, onClose }: { settings: GameSettings; onChange: (p: Partial<GameSettings>) => void; onReset: () => void; onClose: () => void }) {
  const sliderRow = (label: string, value: number, min: number, max: number, step: number, unit: string, key: keyof GameSettings) => (
    <div>
      <div className="flex justify-between text-xs text-slate-300">
        <span>{label}</span>
        <span className="font-telemetry text-amber-400">{value.toFixed(2)}{unit}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange({ [key]: parseFloat(e.target.value) } as Partial<GameSettings>)}
        className="w-full accent-amber-500 mt-1"
      />
    </div>
  );

  return (
    <ModalFrame title="Settings, Camera & Controls" subtitle="Customize graphics, GTA-style camera feel, steering, and mobile touch layout." onClose={onClose}>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* GRAPHICS & WORLD */}
        <div className="bg-[#0d131d] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="font-display text-sm font-bold text-amber-400 tracking-wide">GRAPHICS & WORLD</div>
          <div>
            <label className="text-xs text-slate-400">Graphics Quality</label>
            <div className="grid grid-cols-4 gap-2 mt-1">
              {(['low', 'medium', 'high', 'ultra'] as const).map((q) => (
                <button key={q} onClick={() => onChange({ quality: q })} className={`py-2 rounded-lg text-xs font-semibold capitalize ${settings.quality === q ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-300'}`}>
                  {q}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400">Weather</label>
            <div className="grid grid-cols-4 gap-2 mt-1">
              {(['clear', 'haze', 'rain', 'fog'] as const).map((w) => (
                <button key={w} onClick={() => onChange({ weather: w })} className={`py-2 rounded-lg text-xs font-semibold capitalize ${settings.weather === w ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-300'}`}>
                  {w}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="flex justify-between text-xs text-slate-400">
              <span>Time of Day</span>
              <span className="font-telemetry text-amber-400">{Math.floor(settings.timeOfDay)}:00</span>
            </div>
            <input type="range" min={0} max={23.9} step={0.1} value={settings.timeOfDay} onChange={(e) => onChange({ timeOfDay: parseFloat(e.target.value) })} className="w-full accent-amber-500 mt-1" />
          </div>
          <div>
            <div className="flex justify-between text-xs text-slate-400">
              <span>Audio Volume</span>
              <span className="font-telemetry text-white">{settings.muted ? 'Muted' : `${Math.round(settings.volume * 100)}%`}</span>
            </div>
            <input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => onChange({ volume: parseFloat(e.target.value), muted: false })} className="w-full accent-amber-500 mt-1" />
          </div>
          <div className="pt-2 border-t border-white/10">
            <button onClick={onReset} className="w-full py-2.5 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-300 inline-flex items-center justify-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5" /> Reset Save Data
            </button>
          </div>
        </div>

        {/* CAMERA & CONTROLS */}
        <div className="bg-[#0d131d] border border-white/10 rounded-xl p-5 space-y-3.5">
          <div className="font-display text-sm font-bold text-amber-400 tracking-wide">CAMERA & CONTROLS</div>
          {sliderRow('Camera Sensitivity', settings.cameraSensitivity, 0.3, 2.5, 0.05, 'x', 'cameraSensitivity')}
          {sliderRow('Mouse Sensitivity', settings.mouseSensitivity, 0.3, 2.5, 0.05, 'x', 'mouseSensitivity')}
          {sliderRow('Steering Sensitivity', settings.steeringSensitivity, 0.4, 2.0, 0.05, 'x', 'steeringSensitivity')}
          {sliderRow('Camera Distance', settings.cameraDistance, 0.65, 1.65, 0.05, 'x', 'cameraDistance')}
          {sliderRow('Camera Height', settings.cameraHeight, 0.6, 1.6, 0.05, 'x', 'cameraHeight')}
          {sliderRow('Camera Smoothing', settings.cameraSmoothing, 0.35, 2.0, 0.05, 'x', 'cameraSmoothing')}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={() => onChange({ invertY: !settings.invertY })}
              className={`py-2 rounded-lg border text-xs font-semibold ${settings.invertY ? 'bg-amber-500/20 border-amber-400 text-amber-300' : 'bg-slate-900 border-white/10 text-slate-300'}`}
            >
              Invert Y: {settings.invertY ? 'On' : 'Off'}
            </button>
            <button
              onClick={() => onChange({ autoFollow: !settings.autoFollow })}
              className={`py-2 rounded-lg border text-xs font-semibold ${settings.autoFollow ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300' : 'bg-slate-900 border-white/10 text-slate-300'}`}
            >
              Auto-Follow: {settings.autoFollow ? 'On' : 'Off'}
            </button>
            <button
              onClick={() => onChange({ showTouchControls: !settings.showTouchControls })}
              className="py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-white font-semibold"
            >
              Touch HUD: {settings.showTouchControls ? 'On' : 'Off'}
            </button>
            <button
              onClick={() => onChange({ controllerLayout: settings.controllerLayout === 'standard' ? 'lefty' : 'standard' })}
              className="py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-white font-semibold capitalize"
            >
              Layout: {settings.controllerLayout}
            </button>
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}

export function WeaponsModal({
  save,
  equippedId,
  onEquip,
  onUpgrade,
  onRefillAll,
  onClose,
}: {
  save: SaveData;
  equippedId: WeaponId;
  onEquip: (id: WeaponId) => void;
  onUpgrade: (id: WeaponId, cost: number) => void;
  onRefillAll: () => void;
  onClose: () => void;
}) {
  return (
    <ModalFrame
      title="Underworld Armory & Upgrades"
      subtitle="Upgrade weapon damage up to Level 3 (+18% per level), equip loadouts, and refill all reserve ammo."
      cash={save.cash}
      onClose={onClose}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0d131d] border border-white/10 rounded-xl p-3">
        <div className="text-xs text-slate-300">
          Fictional arcade arsenal ready · Hold <span className="text-amber-400 font-bold">TAB</span> during play for the circular Weapon Wheel.
        </div>
        <button
          onClick={onRefillAll}
          className="px-4 py-1.5 rounded-lg text-xs font-display font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950"
        >
          Refill All Ammo (Free)
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {WEAPONS.map((w) => {
          const lvl = Math.max(0, Math.min(3, save.weaponUpgrades?.[w.id] ?? 0));
          const upCost = (lvl + 1) * 1800;
          const isEquipped = equippedId === w.id;
          const effDamage = Math.round(w.damage * (1 + lvl * 0.18));
          const canUpgrade = w.id !== 'fists' && lvl < 3;

          return (
            <div key={w.id} className="bg-[#0d131d] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium capitalize" style={{ color: w.color }}>
                    {w.kind === 'none' ? 'Melee' : w.kind} · Slot {w.keySlot}
                  </span>
                  <span className="font-telemetry text-amber-300">Lv.{lvl}/3</span>
                </div>
                <div className="font-display text-lg font-bold text-white mt-0.5">{w.name}</div>
                <p className="text-xs text-slate-400 mt-1">{w.description}</p>
                <div className="grid grid-cols-3 gap-2 mt-3 text-[11px] bg-slate-950/70 rounded-lg p-2 border border-white/5">
                  <div>
                    <div className="text-slate-500">Damage</div>
                    <div className="font-telemetry text-white font-bold">{effDamage}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Range</div>
                    <div className="font-telemetry text-white font-bold">{w.range}m</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Mag</div>
                    <div className="font-telemetry text-white font-bold">{w.magSize === 0 ? '∞' : w.magSize}</div>
                  </div>
                </div>
              </div>

              <div className="flex gap-2 pt-2 border-t border-white/10">
                <button
                  onClick={() => onEquip(w.id)}
                  className={`flex-1 py-2 rounded-lg text-xs font-display font-bold ${
                    isEquipped
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  {isEquipped ? 'Equipped' : 'Equip'}
                </button>
                {w.id !== 'fists' && (
                  <button
                    disabled={!canUpgrade || save.cash < upCost}
                    onClick={() => onUpgrade(w.id, upCost)}
                    className="flex-1 py-2 rounded-lg text-xs font-display font-bold bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:bg-slate-800 disabled:text-slate-500 inline-flex items-center justify-center gap-1"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    {lvl >= 3 ? 'Maxed' : `₹${upCost.toLocaleString()}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </ModalFrame>
  );
}

export function ProfileModal({
  save,
  onRecruitCrew,
  onClaimAchievement,
  onImportSave,
  onClose,
}: {
  save: SaveData;
  onRecruitCrew: () => void;
  onClaimAchievement: (id: string, cash: number, rep: number) => void;
  onImportSave: (data: SaveData) => void;
  onClose: () => void;
}) {
  const rank = getGangRankProgress(save.reputation);
  const crewCount = save.crewCount ?? 0;
  const maxCrew = Math.min(3, rank.current.maxCrew);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleExport = () => {
    const json = exportSaveJson(save);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'indian-underworld-save.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Backup downloaded to your device.');
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = importSaveJson(String(reader.result || ''));
      if (parsed) {
        onImportSave(parsed);
        setStatusMsg('Save restored successfully.');
      } else {
        setStatusMsg('Invalid backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <ModalFrame
      title="Gang Empire, Stats & Achievements"
      subtitle="Build your syndicate rank, recruit AI crew companions, claim rewards, and manage offline save backups."
      cash={save.cash}
      onClose={onClose}
    >
      {/* Rank & Crew */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0d131d] border border-white/10 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Current Rank</div>
              <div className="font-display text-2xl font-bold" style={{ color: rank.current.color }}>
                {rank.current.title}
              </div>
            </div>
            <div className="text-right">
              <div className="font-telemetry text-lg font-bold text-amber-400">{save.reputation} REP</div>
              <div className="text-[11px] text-emerald-400">+{rank.current.payoutBonusPct}% Mission Bonus</div>
            </div>
          </div>
          <div className="h-2.5 bg-slate-800 rounded overflow-hidden">
            <div className="h-full bg-amber-400 transition-all" style={{ width: `${rank.progressPct}%` }} />
          </div>
          <div className="text-xs text-slate-400 flex justify-between">
            <span>{rank.current.perks}</span>
            <span>{rank.next ? `${rank.repToNext} REP to ${rank.next.title}` : 'Max Rank Reached'}</span>
          </div>
        </div>

        <div className="bg-[#0d131d] border border-white/10 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-amber-400" /> Syndicate Crew Companions
              </div>
              <div className="font-display text-2xl font-bold text-white mt-0.5">
                {crewCount} / {maxCrew} Active
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Recruited enforcers follow you on foot across the city and engage hostile rivals & police during street fights.
              </p>
            </div>
          </div>
          <button
            disabled={crewCount >= maxCrew || save.cash < CREW_RECRUIT_COST}
            onClick={onRecruitCrew}
            className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xs font-bold disabled:bg-slate-800 disabled:text-slate-500"
          >
            {crewCount >= maxCrew
              ? 'Rank Crew Limit Reached'
              : `Recruit Crew Member (₹${CREW_RECRUIT_COST.toLocaleString()})`}
          </button>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Missions', val: String(save.stats.missionsDone) },
          { label: 'Vehicles Owned', val: `${save.ownedVehicles.length}/${VEHICLES.length}` },
          { label: 'Knockouts', val: String(save.stats.knockouts) },
          { label: 'Escapes', val: String(save.stats.escapes) },
          { label: 'Distance', val: `${save.stats.distanceKm.toFixed(1)} km` },
          { label: 'Top Speed', val: `${Math.round(save.stats.topSpeedKmh)} km/h` },
        ].map((st) => (
          <div key={st.label} className="bg-[#0d131d] border border-white/10 rounded-xl p-3 text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">{st.label}</div>
            <div className="font-telemetry text-lg font-bold text-white mt-0.5">{st.val}</div>
          </div>
        ))}
      </div>

      {/* Territories */}
      <div className="bg-[#0d131d] border border-white/10 rounded-xl p-4 space-y-3">
        <div className="font-display text-sm font-bold text-amber-400 flex items-center gap-2">
          <Shield className="w-4 h-4" /> Controlled Territories (Automatic Tribute / min)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {TERRITORIES.map((t) => {
            const unlocked = save.reputation >= t.requiredRep;
            return (
              <div
                key={t.id}
                className={`rounded-lg p-3 border text-xs ${
                  unlocked ? 'bg-emerald-500/10 border-emerald-400/40' : 'bg-slate-950/60 border-white/10 opacity-70'
                }`}
              >
                <div className="font-semibold text-white">{t.name}</div>
                <div className="text-[10px] text-slate-400">{t.district}</div>
                <div className="font-telemetry text-emerald-400 mt-1.5">+₹{t.incomePerMin}/min</div>
                <div className="text-[10px] mt-0.5 text-slate-400">
                  {unlocked ? 'Controlled' : `Need ${t.requiredRep} REP`}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Achievements */}
      <div className="space-y-3">
        <div className="font-display text-sm font-bold text-amber-400 flex items-center gap-2">
          <Trophy className="w-4 h-4" /> Achievements
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {ACHIEVEMENTS.map((a) => {
            const prog = a.progress(save);
            const complete = prog.current >= prog.target;
            const claimed = (save.claimedAchievements ?? []).includes(a.id);
            const pct = Math.min(100, (prog.current / Math.max(1, prog.target)) * 100);
            return (
              <div key={a.id} className="bg-[#0d131d] border border-white/10 rounded-xl p-4 flex items-center justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-display text-sm font-bold text-white">{a.title}</div>
                  <p className="text-[11px] text-slate-400">{a.description}</p>
                  <div className="h-1.5 bg-slate-800 rounded overflow-hidden mt-2">
                    <div className={`h-full ${complete ? 'bg-emerald-400' : 'bg-amber-400'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1 font-telemetry">
                    {prog.current} / {prog.target} · Reward ₹{a.rewardCash.toLocaleString()} + {a.rewardRep} REP
                  </div>
                </div>
                {claimed ? (
                  <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold">
                    Claimed
                  </span>
                ) : (
                  <button
                    disabled={!complete}
                    onClick={() => onClaimAchievement(a.id, a.rewardCash, a.rewardRep)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-display font-bold disabled:bg-slate-800 disabled:text-slate-500 shrink-0"
                  >
                    Claim
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Offline Backup Export / Import */}
      <div className="bg-[#0d131d] border border-white/10 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-display text-sm font-bold text-white">Offline Save Backup</div>
          <div className="text-xs text-slate-400">
            Progress auto-saves locally on this browser. Export or restore a JSON backup anytime.
            {statusMsg && <span className="text-emerald-400 ml-2">{statusMsg}</span>}
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleExport}
            className="px-3.5 py-2 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-400 text-xs text-white inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export JSON
          </button>
          <label className="cursor-pointer px-3.5 py-2 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-400 text-xs text-white inline-flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5" /> Import JSON
            <input type="file" accept="application/json" className="hidden" onChange={handleFileImport} />
          </label>
        </div>
      </div>
    </ModalFrame>
  );
}
