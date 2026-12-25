import { ArrowLeft, CheckCircle2, RotateCcw } from 'lucide-react';
import { ACHIEVEMENTS } from '../game/data/world';
import { xpRequiredForLevel } from '../game/storage';
import type { GameSettings, GraphicsQuality, SaveData, WeatherType } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (patch: Partial<GameSettings>) => void;
  onResetProgress: () => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onChange, onResetProgress, onClose }: SettingsModalProps) {
  return (
    <div className="fixed inset-0 z-40 bg-[#080b10]/94 flex items-center justify-center p-4 overflow-y-auto custom-scroll">
      <div className="max-w-xl w-full bg-[#0d131d] border border-white/15 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display text-2xl font-bold text-white">Settings</h2>
          <button
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-400/60 text-xs text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
        </div>

        <div className="space-y-4 text-sm">
          {/* Graphics Quality */}
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400 font-medium">Graphics Quality</label>
            <div className="grid grid-cols-3 gap-2">
              {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                <button
                  key={q}
                  onClick={() => onChange({ quality: q })}
                  className={`py-2 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                    settings.quality === q
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900 text-slate-300 border-white/10 hover:border-white/30'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Weather */}
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400 font-medium">Weather Condition</label>
            <div className="grid grid-cols-4 gap-2">
              {(['clear', 'haze', 'rain', 'fog'] as WeatherType[]).map((w) => (
                <button
                  key={w}
                  onClick={() => onChange({ weather: w })}
                  className={`py-2 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                    settings.weather === w
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900 text-slate-300 border-white/10 hover:border-white/30'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          {/* Time of Day */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">Time of Day</span>
              <span className="font-telemetry text-amber-400">
                {String(Math.floor(settings.timeOfDay)).padStart(2, '0')}:
                {String(Math.floor((settings.timeOfDay % 1) * 60)).padStart(2, '0')}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={23.9}
              step={0.1}
              value={settings.timeOfDay}
              onChange={(e) => onChange({ timeOfDay: parseFloat(e.target.value) })}
              className="w-full accent-amber-500"
            />
            <div className="flex gap-2 pt-1">
              {[
                { l: 'Dawn', t: 6.2 },
                { l: 'Noon', t: 12.5 },
                { l: 'Sunset', t: 17.8 },
                { l: 'Night', t: 22.0 },
              ].map((p) => (
                <button
                  key={p.l}
                  onClick={() => onChange({ timeOfDay: p.t })}
                  className="flex-1 py-1 rounded bg-slate-900 border border-white/10 hover:border-amber-400/50 text-xs text-slate-300"
                >
                  {p.l}
                </button>
              ))}
            </div>
          </div>

          {/* Volume */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">Audio Volume</span>
              <span className="font-telemetry text-white">{settings.muted ? 'Muted' : `${Math.round(settings.volume * 100)}%`}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              onChange={(e) => onChange({ volume: parseFloat(e.target.value), muted: false })}
              className="w-full accent-amber-500"
            />
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
            <button
              onClick={() => onChange({ autoDayNight: !settings.autoDayNight })}
              className={`py-2.5 px-3 rounded-lg border text-left font-medium ${
                settings.autoDayNight ? 'bg-amber-500/15 border-amber-400/60 text-amber-200' : 'bg-slate-900 border-white/10 text-slate-400'
              }`}
            >
              Auto Day/Night: {settings.autoDayNight ? 'On' : 'Off'}
            </button>
            <button
              onClick={() => onChange({ showTouchControls: !settings.showTouchControls })}
              className={`py-2.5 px-3 rounded-lg border text-left font-medium ${
                settings.showTouchControls ? 'bg-amber-500/15 border-amber-400/60 text-amber-200' : 'bg-slate-900 border-white/10 text-slate-400'
              }`}
            >
              Touch Controls: {settings.showTouchControls ? 'Shown' : 'Hidden'}
            </button>
            <button
              onClick={() => onChange({ mph: !settings.mph })}
              className="py-2.5 px-3 rounded-lg border bg-slate-900 border-white/10 text-slate-200 text-left font-medium"
            >
              Speed Unit: {settings.mph ? 'MPH' : 'KM/H'}
            </button>
            <button
              onClick={onResetProgress}
              className="py-2.5 px-3 rounded-lg border border-red-500/35 bg-red-950/30 hover:bg-red-900/40 text-red-300 font-medium inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Save Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ProfileModalProps {
  save: SaveData;
  onClose: () => void;
}

export function ProfileModal({ save, onClose }: ProfileModalProps) {
  const xpReq = xpRequiredForLevel(save.level);
  const pct = Math.min(100, Math.round((save.xp / xpReq) * 100));

  const statItems = [
    { label: 'Distance Ridden', value: `${save.stats.totalDistanceKm.toFixed(1)} km` },
    { label: 'Top Speed', value: `${Math.round(save.stats.topSpeedKmh)} km/h` },
    { label: 'Stunts Landed', value: `${save.stats.stuntsLanded}` },
    { label: 'Longest Jump', value: `${save.stats.longestJumpM.toFixed(1)} m` },
    { label: 'Near Misses', value: `${save.stats.nearMisses}` },
    { label: 'Races Won', value: `${save.stats.racesWon}` },
    { label: 'Deliveries Done', value: `${save.stats.deliveriesCompleted}` },
    { label: 'Police Escapes', value: `${save.stats.policeEscapes}` },
  ];

  return (
    <div className="fixed inset-0 z-40 bg-[#080b10]/94 flex flex-col p-4 sm:p-6 overflow-y-auto custom-scroll">
      <div className="max-w-4xl w-full mx-auto space-y-5 pb-8">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-400/60 text-sm text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <div>
              <h2 className="font-display text-2xl font-bold text-white">Rider Profile & Achievements</h2>
              <p className="text-xs text-slate-400">Progress is saved automatically to this device.</p>
            </div>
          </div>
          <div className="text-right">
            <div className="font-display text-lg font-bold text-amber-400">Level {save.level}</div>
            <div className="text-xs font-telemetry text-slate-400">
              {save.xp} / {xpReq} XP ({pct}%)
            </div>
          </div>
        </div>

        <div className="h-2 bg-slate-800 rounded overflow-hidden">
          <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
        </div>

        {/* Career Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {statItems.map((it) => (
            <div key={it.label} className="bg-[#0d131d] border border-white/10 rounded-lg p-3">
              <div className="text-[11px] text-slate-400">{it.label}</div>
              <div className="font-telemetry text-xl font-bold text-white mt-0.5">{it.value}</div>
            </div>
          ))}
        </div>

        {/* Achievements */}
        <div className="space-y-3">
          <h3 className="font-display text-lg font-bold text-white">
            Achievements ({save.achievements.length}/{ACHIEVEMENTS.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ACHIEVEMENTS.map((a) => {
              const unlocked = save.achievements.includes(a.id);
              return (
                <div
                  key={a.id}
                  className={`rounded-xl p-3.5 border flex items-start justify-between gap-3 ${
                    unlocked ? 'bg-amber-500/10 border-amber-400/50' : 'bg-[#0d131d] border-white/10 opacity-70'
                  }`}
                >
                  <div>
                    <div className="font-display text-sm font-bold text-white flex items-center gap-1.5">
                      {unlocked && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
                      {a.title}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{a.description}</p>
                  </div>
                  <div className="text-[11px] font-telemetry text-amber-400 whitespace-nowrap">
                    ₹{a.rewardCoins.toLocaleString()}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
