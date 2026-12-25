import { Camera, Compass, Map as MapIcon, Pause, Volume2, VolumeX, Wrench } from 'lucide-react';
import type { InputState } from '../game/GameEngine';
import type { HudSnapshot } from '../game/types';
import { MinimapCanvas } from './MinimapCanvas';

interface GameHudProps {
  hud: HudSnapshot;
  coins: number;
  level: number;
  mph: boolean;
  muted: boolean;
  showTouchControls: boolean;
  onPause: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onOpenMap: () => void;
  onOpenGarage: () => void;
  onTouch: (partial: Partial<InputState>) => void;
}

export function GameHud({
  hud,
  coins,
  level,
  mph,
  muted,
  showTouchControls,
  onPause,
  onCycleCamera,
  onToggleMute,
  onOpenMap,
  onOpenGarage,
  onTouch,
}: GameHudProps) {
  const displaySpeed = Math.round(mph ? hud.speedKmh * 0.621371 : hud.speedKmh);
  const unitLabel = mph ? 'MPH' : 'KM/H';
  const rpmPct = Math.round(hud.rpmRatio * 100);
  const arcTotal = 215;
  const arcDash = Math.round((rpmPct / 100) * arcTotal);

  const fmtTime = (sec: number) => {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
      {/* TOP BAR */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Coins, Level & Region */}
        <div className="bg-[#0b0f17]/88 border border-white/10 rounded-lg px-3.5 py-2 flex flex-col gap-0.5">
          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-300">
            <span className="font-telemetry text-amber-400 font-semibold">₹{coins.toLocaleString()}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>Lvl {level}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-telemetry text-slate-400">{hud.timeOfDayLabel}</span>
          </div>
          <div className="flex items-center gap-2 text-sm font-display font-semibold tracking-wide text-white">
            <Compass className="w-3.5 h-3.5 text-amber-400" />
            <span>{hud.regionName}</span>
            {hud.weather !== 'clear' && (
              <span className="text-xs font-sans font-normal text-sky-300 capitalize">· {hud.weather}</span>
            )}
          </div>
        </div>

        {/* Top-Center: Active Objective / Race Timer / Position */}
        {hud.mode !== 'freeroam' && (
          <div className="bg-[#0b0f17]/90 border border-amber-500/35 rounded-lg px-4 py-2 text-center min-w-[180px] max-w-[340px]">
            <div className="text-xs text-amber-400 font-medium tracking-wide truncate">{hud.missionTitle}</div>
            <div className="text-sm font-semibold text-white">{hud.objectiveText}</div>
            <div className="mt-1 flex items-center justify-center gap-3 text-xs font-telemetry text-slate-300">
              {hud.timerSec > 0 && (
                <span className={hud.timerSec < 12 ? 'text-red-400 font-bold' : 'text-white'}>
                  {fmtTime(hud.timerSec)}
                </span>
              )}
              {hud.totalRacers > 1 && (
                <span>
                  P{hud.position}/{hud.totalRacers}
                </span>
              )}
              {hud.totalLaps > 1 && (
                <span>
                  Lap {hud.lap}/{hud.totalLaps}
                </span>
              )}
              {hud.mode === 'police_chase' && (
                <span className="text-red-400">Wanted {hud.wantedLevel}</span>
              )}
            </div>
          </div>
        )}

        {/* Top-Right: Quick Actions */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            onClick={onOpenMap}
            title="Open-World Map"
            className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg bg-[#0b0f17]/88 border border-white/10 hover:border-amber-400/60 text-slate-200 hover:text-amber-300 flex items-center justify-center transition-colors"
          >
            <MapIcon className="w-4 h-4" />
          </button>
          <button
            onClick={onOpenGarage}
            title="Garage"
            className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg bg-[#0b0f17]/88 border border-white/10 hover:border-amber-400/60 text-slate-200 hover:text-amber-300 flex items-center justify-center transition-colors"
          >
            <Wrench className="w-4 h-4" />
          </button>
          <button
            onClick={onCycleCamera}
            title="Change Camera (C)"
            className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg bg-[#0b0f17]/88 border border-white/10 hover:border-amber-400/60 text-slate-200 hover:text-amber-300 flex items-center justify-center transition-colors"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleMute}
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
            className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg bg-[#0b0f17]/88 border border-white/10 hover:border-amber-400/60 text-slate-200 hover:text-amber-300 flex items-center justify-center transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={onPause}
            title="Pause (Esc)"
            className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg bg-[#0b0f17]/88 border border-white/10 hover:border-amber-400/60 text-slate-200 hover:text-amber-300 flex items-center justify-center transition-colors"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* CENTER NOTIFICATIONS */}
      <div className="flex flex-col items-center gap-2 my-auto pointer-events-none">
        {hud.bannerMessage && (
          <div className="bg-[#0b0f17]/88 border border-amber-500/40 rounded-lg px-4 py-1.5 text-sm font-display font-semibold tracking-wide text-amber-300">
            {hud.bannerMessage}
          </div>
        )}
        {hud.activeStunt && (
          <div className="text-center">
            <div className="font-display text-xl sm:text-2xl font-bold text-amber-400 tracking-wide">
              {hud.activeStunt}
            </div>
            {hud.combo > 1 && (
              <div className="text-xs font-telemetry text-white/90">{hud.combo}x Combo</div>
            )}
          </div>
        )}
        {hud.interactPrompt && (
          <div className="bg-amber-500 text-slate-950 font-semibold text-sm px-4 py-1.5 rounded-lg">
            {hud.interactPrompt}
          </div>
        )}
      </div>

      {/* BOTTOM CLUSTER */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: Rotating Minimap */}
        <div className="hidden sm:flex flex-col gap-1.5">
          <div className="relative rounded-full overflow-hidden">
            <MinimapCanvas hud={hud} size={140} />
          </div>
          <div className="text-[11px] text-slate-400 font-telemetry text-center">
            WASD Ride · Space Drift · Shift Nitro · Q Wheelie · H Horn
          </div>
        </div>

        {/* Bottom-Right: Digital Speedometer & Bars */}
        <div className="ml-auto bg-[#0b0f17]/90 border border-white/10 rounded-xl p-3 flex items-center gap-3.5">
          {/* Fuel, Health, Nitro vertical/horizontal bars */}
          <div className="flex flex-col gap-2 w-24 text-[10px] font-telemetry">
            <div>
              <div className="flex justify-between text-sky-300 mb-0.5">
                <span>NITRO</span>
                <span>{Math.round(hud.nitro)}%</span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                <div className="h-full bg-sky-400 transition-all duration-75" style={{ width: `${hud.nitro}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-amber-300 mb-0.5">
                <span>FUEL</span>
                <span>{Math.round(hud.fuel)}%</span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                <div className="h-full bg-amber-400 transition-all duration-75" style={{ width: `${hud.fuel}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-emerald-300 mb-0.5">
                <span>BIKE</span>
                <span>{Math.round(hud.health)}%</span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${hud.health < 35 ? 'bg-red-500' : 'bg-emerald-400'}`}
                  style={{ width: `${hud.health}%` }}
                />
              </div>
            </div>
          </div>

          {/* SVG Tachometer + Speed */}
          <div className="relative w-[108px] h-[94px] flex items-center justify-center">
            <svg viewBox="0 0 110 100" className="w-full h-full">
              <path
                d="M 16 82 A 44 44 0 1 1 94 82"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <path
                d="M 16 82 A 44 44 0 1 1 94 82"
                fill="none"
                stroke={rpmPct > 85 ? '#ef4444' : '#f59e0b'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={`${arcDash} ${arcTotal}`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
              <span className="font-telemetry text-3xl font-bold leading-none text-white">{displaySpeed}</span>
              <span className="text-[10px] tracking-widest text-slate-400 mt-0.5">{unitLabel}</span>
              <span className="mt-1 text-[11px] font-display font-bold text-amber-400">
                {hud.gear === 0 ? 'N' : `G${hud.gear}`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* MOBILE / TOUCH CONTROLS */}
      {showTouchControls && (
        <div className="pointer-events-auto fixed bottom-24 left-3 right-3 flex items-end justify-between z-30">
          <div className="flex gap-2">
            <button
              onPointerDown={() => onTouch({ left: true })}
              onPointerUp={() => onTouch({ left: false })}
              onPointerLeave={() => onTouch({ left: false })}
              onPointerCancel={() => onTouch({ left: false })}
              className="w-14 h-14 rounded-xl bg-[#0b0f17]/80 border border-white/20 text-white font-display text-lg font-bold active:bg-amber-500 active:text-slate-950"
            >
              L
            </button>
            <button
              onPointerDown={() => onTouch({ right: true })}
              onPointerUp={() => onTouch({ right: false })}
              onPointerLeave={() => onTouch({ right: false })}
              onPointerCancel={() => onTouch({ right: false })}
              className="w-14 h-14 rounded-xl bg-[#0b0f17]/80 border border-white/20 text-white font-display text-lg font-bold active:bg-amber-500 active:text-slate-950"
            >
              R
            </button>
            <button
              onPointerDown={() => onTouch({ horn: true })}
              onPointerUp={() => onTouch({ horn: false })}
              onPointerLeave={() => onTouch({ horn: false })}
              className="w-12 h-14 rounded-xl bg-[#0b0f17]/80 border border-white/20 text-amber-300 text-xs font-semibold active:bg-amber-500 active:text-slate-950"
            >
              Horn
            </button>
          </div>
          <div className="flex gap-2 items-end">
            <div className="flex flex-col gap-1.5">
              <button
                onPointerDown={() => onTouch({ nitro: true, forward: true })}
                onPointerUp={() => onTouch({ nitro: false, forward: false })}
                onPointerLeave={() => onTouch({ nitro: false, forward: false })}
                className="px-3 h-11 rounded-lg bg-sky-500/85 text-slate-950 font-display text-xs font-bold"
              >
                Nitro
              </button>
              <button
                onPointerDown={() => onTouch({ wheelie: true })}
                onPointerUp={() => onTouch({ wheelie: false })}
                onPointerLeave={() => onTouch({ wheelie: false })}
                className="px-3 h-11 rounded-lg bg-[#0b0f17]/85 border border-white/20 text-amber-300 font-display text-xs font-bold"
              >
                Stunt
              </button>
            </div>
            <button
              onPointerDown={() => onTouch({ backward: true, handbrake: true })}
              onPointerUp={() => onTouch({ backward: false, handbrake: false })}
              onPointerLeave={() => onTouch({ backward: false, handbrake: false })}
              className="w-14 h-16 rounded-xl bg-red-600/85 text-white font-display text-xs font-bold"
            >
              Brake
            </button>
            <button
              onPointerDown={() => onTouch({ forward: true })}
              onPointerUp={() => onTouch({ forward: false })}
              onPointerLeave={() => onTouch({ forward: false })}
              className="w-16 h-20 rounded-xl bg-amber-500 text-slate-950 font-display text-sm font-bold"
            >
              Gas
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
