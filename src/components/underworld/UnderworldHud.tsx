import { Bomb, Camera, Car, Crosshair, Flag, Map as MapIcon, Pause, RotateCw, Shield, ShieldAlert, Shirt, Star, Trophy, Volume2, VolumeX, Wrench } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ControlInput } from '../../game/underworld/UnderworldEngine';
import type { HudState, WeaponId } from '../../game/underworld/types';
import { WeaponIcon, WeaponWheel } from './WeaponWheel';

interface UnderworldHudProps {
  hud: HudState;
  muted: boolean;
  showTouch: boolean;
  controllerLayout: 'standard' | 'lefty';
  onPause: () => void;
  onOpen: (s: 'map' | 'garage' | 'missions' | 'outfits' | 'weapons' | 'profile') => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onEnterExit: () => void;
  onInteract: () => void;
  onPunch: () => void;
  onSwitchVehicle: () => void;
  onSkipIntro: () => void;
  onToggleEngine: () => void;
  onToggleGarageDoor: () => void;
  onCameraDrag: (dx: number, dy: number) => void;
  onTouch: (partial: Partial<ControlInput>) => void;
  onSelectWeapon: (id: WeaponId) => void;
  onCycleWeapon: () => void;
  onFireTap: () => void;
  onReload: () => void;
  onThrowGrenade: () => void;
  onDetonateStickies: () => void;
  onSetWeaponWheelOpen: (open: boolean) => void;
  onSetAiming: (aiming: boolean) => void;
}

export function UnderworldHud({
  hud,
  muted,
  showTouch,
  controllerLayout,
  onPause,
  onOpen,
  onCycleCamera,
  onToggleMute,
  onEnterExit,
  onInteract,
  onPunch,
  onSwitchVehicle,
  onSkipIntro,
  onToggleEngine,
  onToggleGarageDoor,
  onCameraDrag,
  onTouch,
  onSelectWeapon,
  onCycleWeapon,
  onFireTap,
  onReload,
  onThrowGrenade,
  onDetonateStickies,
  onSetWeaponWheelOpen,
  onSetAiming,
}: UnderworldHudProps) {
  const radarRef = useRef<HTMLCanvasElement | null>(null);
  const [touchAimToggle, setTouchAimToggle] = useState(false);

  // Independent multi-touch pointer tracking for joystick & camera pad
  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });

  const camPointerId = useRef<number | null>(null);
  const camLastPos = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = radarRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = 144;
    const r = size / 2;
    const scale = 0.5;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r - 3, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.clip();

    ctx.translate(r, r);
    ctx.rotate(hud.playerHeading);

    const pt = (wx: number, wz: number): [number, number] => [(wx - hud.playerX) * scale, (wz - hud.playerZ) * scale];
    const [bx, bz] = pt(-180, -180);
    ctx.fillStyle = '#18212b';
    ctx.fillRect(bx, bz, 360 * scale, 360 * scale);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(bx, bz, 360 * scale, 360 * scale);
    ctx.setLineDash([]);

    // Mansion compound highlight (-162..-62, 73..139)
    const [mx, mz] = pt(-162, 73);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
    ctx.fillRect(mx, mz, 100 * scale, 66 * scale);

    const line = (x1: number, z1: number, x2: number, z2: number, w: number, col = '#475569') => {
      const [a, b] = pt(x1, z1);
      const [c, d] = pt(x2, z2);
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.stroke();
    };

    // Exact 12 m road grid of raven_city_v3.glb
    for (const c of [-168, -112, -56, 0, 56, 112, 168]) {
      line(-168, c, 168, c, c === 0 || Math.abs(c) === 168 ? 5.2 : 4.2, '#64748b');
      if (c === -112) {
        line(c, -168, c, 56, 4.2, '#64748b');
      } else {
        line(c, -168, c, 168, c === 0 || Math.abs(c) === 168 ? 5.2 : 4.2, '#64748b');
      }
    }

    for (const d of hud.radarDots) {
      const [ex, ez] = pt(d.x, d.z);
      const dist = Math.hypot(ex, ez);
      const maxD = r - 9;
      if (dist > maxD && d.type !== 'mission' && d.type !== 'police' && d.type !== 'helicopter' && d.type !== 'army') continue;
      const cx = dist > maxD ? (ex / dist) * maxD : ex;
      const cz = dist > maxD ? (ez / dist) * maxD : ez;

      ctx.fillStyle = d.color;
      if (d.type === 'mission') {
        ctx.beginPath();
        ctx.arc(cx, cz, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (d.type === 'helicopter') {
        ctx.save();
        ctx.translate(cx, cz);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-3.6, -3.6, 7.2, 7.2);
        ctx.restore();
      } else if (d.type === 'roadblock') {
        ctx.fillRect(cx - 4.5, cz - 1.6, 9, 3.2);
      } else if (d.type === 'landmark' || d.type === 'army') {
        ctx.fillRect(cx - 2.8, cz - 2.8, 5.6, 5.6);
      } else {
        ctx.beginPath();
        ctx.arc(cx, cz, d.type === 'police' ? 3.8 : 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    ctx.save();
    ctx.translate(r, r);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(r, r, r - 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = hud.wantedLevel >= 4 ? '#f43f5e' : hud.wantedLevel > 0 ? '#ef4444' : 'rgba(245, 158, 11, 0.65)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }, [hud]);

  // --- Virtual Joystick Handlers (multi-touch safe) ---
  const JOY_RADIUS = 46;
  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    setJoyKnob({ x: 0, y: 0, active: true });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId || !joyOrigin.current) return;
    e.stopPropagation();
    let dx = e.clientX - joyOrigin.current.x;
    let dy = e.clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > JOY_RADIUS) {
      dx = (dx / dist) * JOY_RADIUS;
      dy = (dy / dist) * JOY_RADIUS;
    }
    setJoyKnob({ x: dx, y: dy, active: true });
    const nx = dx / JOY_RADIUS;
    const ny = dy / JOY_RADIUS;
    onTouch({ moveX: nx, moveY: -ny, sprint: Math.hypot(nx, ny) > 0.86 });
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    joyPointerId.current = null;
    joyOrigin.current = null;
    setJoyKnob({ x: 0, y: 0, active: false });
    onTouch({ moveX: 0, moveY: 0, sprint: false });
  };

  // --- Dedicated Multi-Touch Camera Pad Handlers ---
  const handleCamStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== null) return;
    camPointerId.current = e.pointerId;
    camLastPos.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleCamMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId || !camLastPos.current) return;
    const dx = e.clientX - camLastPos.current.x;
    const dy = e.clientY - camLastPos.current.y;
    camLastPos.current = { x: e.clientX, y: e.clientY };
    onCameraDrag(dx, dy);
  };

  const handleCamEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    camPointerId.current = null;
    camLastPos.current = null;
  };

  if (hud.introActive) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 bg-gradient-to-t from-[#080b10]/70 via-transparent to-[#080b10]/45">
        <div className="text-center">
          <div className="font-display text-xs tracking-[0.28em] text-amber-400">LUXURY RESIDENCE · WEST HILLS</div>
          <div className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">Welcome Home</div>
        </div>
        <div className="flex items-center justify-between">
          <div className="text-xs text-slate-300">Walk downstairs to your personal garage to drive your vehicles.</div>
          <button
            onClick={onSkipIntro}
            className="pointer-events-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xs font-bold"
          >
            Skip Intro [Space]
          </button>
        </div>
      </div>
    );
  }

  const isLefty = controllerLayout === 'lefty';
  const showCrosshair = !hud.inVehicle && !hud.weaponWheelOpen && (hud.isAiming || hud.equippedWeaponId !== 'fists');
  const isSniperScope = hud.isAiming && hud.equippedWeaponId === 'sniper_rifle' && !hud.inVehicle;
  const activeWeaponSlot = hud.weapons.find((w) => w.id === hud.equippedWeaponId);

  const policeLabel =
    hud.policeState === 'searching'
      ? `SEARCH ${Math.round(hud.wantedCooldownPct)}%`
      : hud.armyActive
      ? 'ARMY ALERT'
      : hud.policeState === 'investigating'
      ? 'INVESTIGATE'
      : 'PURSUIT';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4 select-none">
      {/* Low-Health Danger Vignette */}
      {hud.health < 35 && hud.health > 0 && (
        <div className="pointer-events-none fixed inset-0 z-10 bg-[radial-gradient(circle,transparent_48%,rgba(220,38,38,0.42)_100%)] animate-pulse" />
      )}

      {/* Temporary Animation Debug Overlay */}
      {hud.debugAnimLabel && (
        <div className="pointer-events-none fixed top-3 left-1/2 -translate-x-1/2 z-30 rounded bg-black/75 border border-amber-400/50 px-2.5 py-0.5 font-mono text-[11px] text-amber-300">
          ANIM: {hud.debugAnimLabel}
        </div>
      )}

      {/* Sniper Scope Vignette Overlay */}
      {isSniperScope && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          <div className="w-[320px] h-[320px] sm:w-[440px] sm:h-[440px] rounded-full border-2 border-emerald-400/75 shadow-[0_0_0_9999px_rgba(4,7,12,0.86)] relative">
            <div className="absolute inset-x-0 top-1/2 h-px bg-emerald-400/60" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-emerald-400/60" />
          </div>
        </div>
      )}

      {/* Dynamic Center Crosshair */}
      {showCrosshair && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className={`relative transition-transform duration-75 ${hud.isAiming ? 'scale-75' : 'scale-100'}`}>
            <div className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
            {!isSniperScope && (
              <>
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 w-0.5 h-2 bg-white/90" />
                <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 w-0.5 h-2 bg-white/90" />
                <span className="absolute -left-3 top-1/2 -translate-y-1/2 w-2 h-0.5 bg-white/90" />
                <span className="absolute -right-3 top-1/2 -translate-y-1/2 w-2 h-0.5 bg-white/90" />
              </>
            )}
            {hud.hitMarker && (
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="w-5 h-0.5 bg-red-400 rotate-45 absolute" />
                <span className="w-5 h-0.5 bg-red-400 -rotate-45 absolute" />
              </div>
            )}
          </div>
        </div>
      )}

      {/* GTA-Style Circular Weapon Selection Wheel */}
      {hud.weaponWheelOpen && (
        <WeaponWheel
          weapons={hud.weapons}
          equippedId={hud.equippedWeaponId}
          onSelect={onSelectWeapon}
          onClose={() => onSetWeaponWheelOpen(false)}
        />
      )}

      {/* Dedicated Touch Camera Control Zone (behind HUD buttons, allows simultaneous movement + camera look) */}
      {showTouch && (
        <div
          onPointerDown={handleCamStart}
          onPointerMove={handleCamMove}
          onPointerUp={handleCamEnd}
          onPointerCancel={handleCamEnd}
          onLostPointerCapture={handleCamEnd}
          aria-label="Touch camera look zone"
          className={`pointer-events-auto fixed top-16 bottom-16 ${isLefty ? 'left-0 right-1/3' : 'left-1/3 right-0'} z-0 touch-none`}
        />
      )}

      {/* TOP ROW */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        {/* Top-Left: Cash, Health, Armour, Stamina, District */}
        <div className="bg-[#0b0f17]/90 border border-white/10 rounded-xl px-3.5 py-2.5 min-w-[180px] space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="font-telemetry text-lg font-bold text-emerald-400">₹{hud.cash.toLocaleString()}</span>
            <span className="text-[11px] font-telemetry text-amber-300">{hud.reputation} REP</span>
          </div>
          <div className="space-y-1">
            {/* Health */}
            <div className="h-2 bg-slate-800 rounded overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${hud.health < 35 ? 'bg-red-500' : 'bg-emerald-400'}`}
                style={{ width: `${Math.min(100, (hud.health / hud.maxHealth) * 100)}%` }}
              />
            </div>
            {/* Armour */}
            <div className="flex items-center gap-1">
              <Shield className="w-3 h-3 text-sky-400 shrink-0" />
              <div className="h-1.5 flex-1 bg-slate-800 rounded overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-all duration-100"
                  style={{ width: `${Math.min(100, (hud.armour / hud.maxArmour) * 100)}%` }}
                />
              </div>
            </div>
            {/* Stamina */}
            <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
              <div className="h-full bg-amber-400 transition-all duration-100" style={{ width: `${hud.stamina}%` }} />
            </div>
          </div>
          <div className="text-[11px] text-slate-300 font-medium flex items-center justify-between">
            <span className="truncate max-w-[125px]">{hud.districtName}</span>
            <span className="font-telemetry text-slate-400">{hud.timeClock}</span>
          </div>
        </div>

        {/* Top-Center: Mission Stage, Objective, Distance & Timer */}
        {hud.activeMissionTitle && (
          <div className="bg-[#0b0f17]/92 border border-amber-500/50 rounded-xl px-4 py-2 text-center max-w-[320px] shadow-lg">
            <div className="flex items-center justify-center gap-2">
              <span className="text-xs font-semibold text-amber-400 truncate">{hud.activeMissionTitle}</span>
              {hud.missionProgressText && (
                <span className="text-[10px] font-telemetry font-bold text-slate-950 bg-amber-400 px-1.5 py-0.5 rounded">
                  {hud.missionProgressText}
                </span>
              )}
            </div>
            <div className="text-sm font-bold text-white mt-0.5">{hud.activeMissionObj}</div>
            <div className="text-xs font-telemetry text-slate-300 mt-0.5">
              Time: <span className={hud.activeMissionTimer < 15 ? 'text-red-400 font-bold' : 'text-white'}>{hud.activeMissionTimer}s</span>
            </div>
          </div>
        )}

        {/* Top-Right: Action Buttons + Camera Mode Badge + 5-Star Wanted System */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="pointer-events-auto flex flex-wrap justify-end items-center gap-1.5">
            <button onClick={() => onOpen('weapons')} title="Armory & Weapons" className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#0b0f17]/90 border border-white/10 hover:border-amber-400 text-rose-300 flex items-center justify-center active:scale-95">
              <Crosshair className="w-4 h-4" />
            </button>
            <button onClick={() => onOpen('profile')} title="Gang Profile & Achievements" className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#0b0f17]/90 border border-white/10 hover:border-amber-400 text-emerald-300 flex items-center justify-center active:scale-95">
              <Trophy className="w-4 h-4" />
            </button>
            <button onClick={() => onOpen('missions')} title="Missions" className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#0b0f17]/90 border border-white/10 hover:border-amber-400 text-amber-300 flex items-center justify-center active:scale-95">
              <Flag className="w-4 h-4" />
            </button>
            <button onClick={() => onOpen('garage')} title="Garage" className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#0b0f17]/90 border border-white/10 hover:border-amber-400 text-sky-300 flex items-center justify-center active:scale-95">
              <Wrench className="w-4 h-4" />
            </button>
            <button onClick={() => onOpen('outfits')} title="Outfits" className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#0b0f17]/90 border border-white/10 hover:border-amber-400 text-pink-300 flex items-center justify-center active:scale-95">
              <Shirt className="w-4 h-4" />
            </button>
            <button onClick={() => onOpen('map')} title="City Map" className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#0b0f17]/90 border border-white/10 hover:border-amber-400 text-slate-200 flex items-center justify-center active:scale-95">
              <MapIcon className="w-4 h-4" />
            </button>
            <button
              onClick={onCycleCamera}
              title="Cycle Camera Mode (C)"
              className="h-10 sm:h-9 px-2.5 rounded-lg bg-[#0b0f17]/90 border border-white/15 hover:border-amber-400 text-slate-100 inline-flex items-center gap-1.5 active:scale-95"
            >
              <Camera className="w-4 h-4 text-amber-400" />
              <span className="hidden md:inline text-[10px] font-telemetry font-semibold tracking-wide">{hud.cameraModeLabel}</span>
            </button>
            <button onClick={onToggleMute} title="Audio" className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#0b0f17]/90 border border-white/10 hover:border-amber-400 text-slate-200 flex items-center justify-center active:scale-95">
              {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button onClick={onPause} title="Pause (Esc)" className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#0b0f17]/90 border border-white/10 hover:border-amber-400 text-white flex items-center justify-center active:scale-95">
              <Pause className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col items-end gap-1">
            {/* 5-Star Wanted Level Indicator */}
            <div className={`bg-[#0b0f17]/92 border rounded-lg px-2.5 py-1.5 flex items-center gap-1 ${hud.wantedLevel >= 4 ? 'border-red-500' : hud.wantedLevel > 0 ? 'border-red-500/70' : 'border-white/10'}`}>
              <ShieldAlert className={`w-3.5 h-3.5 mr-0.5 ${hud.wantedLevel > 0 ? 'text-red-400' : 'text-slate-600'}`} />
              {[1, 2, 3, 4, 5].map((lvl) => (
                <Star
                  key={lvl}
                  className={`w-4 h-4 ${
                    lvl <= hud.wantedLevel
                      ? lvl >= 5
                        ? 'text-red-400 fill-red-400'
                        : 'text-amber-400 fill-amber-400'
                      : 'text-slate-700'
                  }`}
                />
              ))}
            </div>
            {hud.wantedLevel > 0 && (
              <div className="bg-[#0b0f17]/92 border border-red-500/40 rounded px-2 py-0.5 text-[10px] font-telemetry flex items-center gap-2 text-red-200">
                <span>{policeLabel}</span>
                {typeof hud.pursuitTimerSec === 'number' && (
                  <span className="text-amber-300 font-bold">
                    {`${String(Math.floor(Math.max(0, hud.pursuitTimerSec) / 60)).padStart(2, '0')}:${String(Math.floor(Math.max(0, hud.pursuitTimerSec) % 60)).padStart(2, '0')}`}
                  </span>
                )}
                {hud.policeUnitsActive > 0 && <span className="text-slate-300">{hud.policeUnitsActive}U</span>}
                {(hud.policeOfficersActive ?? 0) > 0 && <span className="text-amber-200">{hud.policeOfficersActive}O</span>}
                {hud.helicoptersActive > 0 && <span className="text-sky-300">{hud.helicoptersActive}H</span>}
                {typeof hud.policeNearestDistM === 'number' && <span className="text-slate-400">{hud.policeNearestDistM}m</span>}
              </div>
            )}
            {hud.inVehicle && (hud.vehicleDamagePct ?? 0) > 5 && (
              <div className={`bg-[#0b0f17]/92 border rounded px-2 py-0.5 text-[10px] font-telemetry flex items-center gap-2 ${(hud.vehicleDamagePct ?? 0) >= 71 ? 'border-red-500/70 text-red-300' : 'border-amber-400/50 text-amber-200'}`}>
                <span className="uppercase">{hud.vehicleDamageTier ?? 'minor'}</span>
                <span>DMG {Math.round(hud.vehicleDamagePct ?? 0)}%</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* CENTER FEEDBACK */}
      <div className="relative z-10 my-auto flex flex-col items-center gap-2">
        {hud.resultBanner && (
          <div className={`bg-[#0b0f17]/95 border rounded-xl px-6 py-4 text-center max-w-sm ${hud.resultBanner.won ? 'border-amber-400' : 'border-red-500'}`}>
            <div className={`font-display text-2xl font-bold ${hud.resultBanner.won ? 'text-amber-400' : 'text-red-400'}`}>
              {hud.resultBanner.won ? 'Mission Passed!' : 'Mission Failed'}
            </div>
            <div className="text-sm text-white mt-0.5">{hud.resultBanner.title}</div>
            <div className="text-xs text-slate-300 mt-1">{hud.resultBanner.reason}</div>
            {hud.resultBanner.won && (
              <div className="text-sm font-telemetry text-emerald-400 mt-2">
                +₹{hud.resultBanner.cash.toLocaleString()} · +{hud.resultBanner.rep} REP
              </div>
            )}
          </div>
        )}
        {hud.notification && (
          <div className="bg-[#0b0f17]/90 border border-amber-400/40 rounded-lg px-4 py-1.5 text-sm font-medium text-amber-200">
            {hud.notification}
          </div>
        )}
        {hud.npcSpeech && (
          <div className="bg-[#0b0f17]/92 border border-white/15 rounded-lg px-4 py-1.5 text-xs text-white max-w-md text-center">
            {hud.npcSpeech}
          </div>
        )}
        {hud.interactPrompt && (
          <div className="bg-amber-500 text-slate-950 font-semibold text-sm px-4 py-1.5 rounded-lg shadow">
            {hud.interactPrompt}
          </div>
        )}
      </div>

      {/* BOTTOM ROW */}
      <div className="relative z-10 flex items-end justify-between gap-3">
        {/* Minimap */}
        <div className="hidden sm:flex flex-col gap-1.5">
          <canvas ref={radarRef} width={144} height={144} className="block" />
          <div className="text-[10px] font-telemetry text-slate-300/90">
            WASD Move · RMB Aim · LMB Fire · TAB Wheel · R Reload · B Detonate · C Cam · E Vehicle
          </div>
        </div>

        {/* Vehicle Speedometer OR Weapon & On-Foot Panel */}
        {hud.inVehicle ? (
          <div className={`pointer-events-auto ml-auto bg-[#0b0f17]/92 border border-white/15 rounded-xl px-4 py-2.5 flex items-center gap-4 ${showTouch ? 'mb-40 sm:mb-0' : ''}`}>
            <div className="text-left">
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-amber-400 font-semibold uppercase tracking-wide">{hud.vehicleCategory}</span>
                <button
                  onClick={onToggleEngine}
                  className={`text-[10px] font-telemetry px-1.5 py-0.5 rounded border ${hud.engineOn ? 'border-emerald-400/60 text-emerald-300' : 'border-red-400/60 text-red-300'}`}
                >
                  {hud.engineOn ? 'ENG ON' : 'ENG OFF'}
                </button>
              </div>
              <div className="font-display text-sm font-bold text-white">{hud.vehicleName}</div>
              <div className="mt-1.5 w-32 space-y-1">
                <div className="flex justify-between text-[10px] font-telemetry text-slate-400">
                  <span>Integrity</span>
                  <span>{hud.vehicleHealthPct}%</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                  <div className={`h-full ${hud.vehicleHealthPct < 35 ? 'bg-red-500' : 'bg-sky-400'}`} style={{ width: `${hud.vehicleHealthPct}%` }} />
                </div>
              </div>
              <div className="hidden sm:block text-[10px] font-telemetry text-slate-400 mt-1">
                {hud.isAircraft
                  ? 'Space Climb · Z Descend · K Engine · E Exit'
                  : `K Engine · G Garage · L Lights ${hud.headlightsOn ? 'ON' : 'OFF'} · E Exit`}
              </div>
            </div>
            <div className="text-right min-w-[74px]">
              <div className="font-telemetry text-4xl font-bold text-white leading-none">{hud.speedKmh}</div>
              <div className="text-[10px] tracking-widest text-slate-400 mt-0.5">KM/H</div>
              <div className="text-xs font-display font-bold text-amber-400 mt-1">
                {hud.isAircraft ? `ALT ${hud.altitudeM}m` : hud.gear === 0 ? 'N' : `G${hud.gear}`}
              </div>
            </div>
          </div>
        ) : (
          <div className={`pointer-events-auto ml-auto flex-col items-end gap-2 ${showTouch ? 'hidden sm:flex' : 'flex'}`}>
            {/* Placed Sticky Detonate Banner */}
            {hud.stickyCount > 0 && (
              <button
                onClick={onDetonateStickies}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-display text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Bomb className="w-3.5 h-3.5" />
                Detonate {hud.stickyCount} Sticky [B]
              </button>
            )}

            {/* Equipped Weapon & Ammo Card */}
            <div className="bg-[#0b0f17]/92 border border-white/15 rounded-xl px-3.5 py-2 min-w-[232px]">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => onSetWeaponWheelOpen(true)}
                  title="Open Weapon Wheel (TAB)"
                  className="w-11 h-11 rounded-lg bg-amber-500/15 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0 hover:bg-amber-500/25"
                >
                  <WeaponIcon id={hud.equippedWeaponId} className="w-6 h-6" />
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-bold text-white truncate">{hud.weaponName}</span>
                    <span className="text-[9px] font-telemetry text-amber-400">TAB</span>
                  </div>
                  <div className="flex items-baseline justify-between mt-0.5">
                    {activeWeaponSlot && activeWeaponSlot.magSize > 0 ? (
                      <span className="font-telemetry text-lg font-bold text-white">
                        {hud.ammoInMag}
                        <span className="text-xs text-slate-400"> / {hud.ammoReserve}</span>
                      </span>
                    ) : (
                      <span className="font-telemetry text-xs font-semibold text-slate-400">MELEE · Q</span>
                    )}
                    {activeWeaponSlot && activeWeaponSlot.magSize > 0 && (
                      <button
                        onClick={onReload}
                        className="text-[10px] font-telemetry text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
                      >
                        <RotateCw className="w-3 h-3" /> R
                      </button>
                    )}
                  </div>
                  {hud.isReloading && (
                    <div className="h-1 bg-slate-800 rounded overflow-hidden mt-1">
                      <div className="h-full bg-amber-400" style={{ width: `${hud.reloadPct}%` }} />
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={onToggleGarageDoor}
                className="px-3 py-2 rounded-lg bg-[#0b0f17]/90 border border-white/15 hover:border-amber-400 text-xs font-semibold text-white"
              >
                Gate [G]: {hud.garageDoorOpen ? 'Open' : 'Closed'}
              </button>
              <button
                onClick={onSwitchVehicle}
                className="px-3 py-2 rounded-lg bg-[#0b0f17]/90 border border-white/15 hover:border-amber-400 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <Car className="w-4 h-4 text-amber-400" />
                Vehicle [V]
              </button>
              <button
                onClick={onPunch}
                className="px-3 py-2 rounded-lg bg-red-600/85 hover:bg-red-500 text-xs font-display font-bold text-white"
              >
                Melee [Q]
              </button>
            </div>
          </div>
        )}
      </div>

      {/* MOBILE MULTI-TOUCH CONTROLS (Large Joystick + Right Combat & Action Cluster >= 44px targets) */}
      {showTouch && (
        <div
          className={`pointer-events-none fixed bottom-3 left-3 right-3 flex items-end justify-between z-30 ${isLefty ? 'flex-row-reverse' : 'flex-row'}`}
        >
          {/* Virtual Joystick with moving thumb knob */}
          <div
            onPointerDown={handleJoyStart}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyEnd}
            onPointerCancel={handleJoyEnd}
            onLostPointerCapture={handleJoyEnd}
            className={`pointer-events-auto relative w-32 h-32 rounded-full border-2 flex items-center justify-center touch-none transition-colors ${
              joyKnob.active ? 'bg-[#0b0f17]/80 border-amber-400' : 'bg-[#0b0f17]/60 border-white/25'
            }`}
          >
            <div
              className="w-12 h-12 rounded-full bg-amber-500/90 border-2 border-white/40 shadow-lg pointer-events-none"
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
            />
          </div>

          {/* Action & Combat Buttons Cluster */}
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            {!hud.inVehicle && (
              <div className="flex gap-1.5">
                {hud.stickyCount > 0 && (
                  <button
                    onPointerDown={(e) => { e.stopPropagation(); onDetonateStickies(); }}
                    className="min-w-[48px] min-h-[44px] px-2.5 rounded-xl bg-rose-600 border border-white/25 text-white font-display text-[11px] font-bold touch-none active:scale-95"
                  >
                    BOOM
                  </button>
                )}
                <button
                  onPointerDown={(e) => { e.stopPropagation(); onSetWeaponWheelOpen(true); }}
                  className="min-w-[48px] min-h-[44px] px-2.5 rounded-xl bg-[#0b0f17]/88 border border-amber-400/50 text-amber-300 font-display text-[10px] font-bold inline-flex items-center gap-1 touch-none active:scale-95"
                  aria-label="Weapon Wheel"
                >
                  <WeaponIcon id={hud.equippedWeaponId} className="w-4 h-4" />
                  <span>{activeWeaponSlot && activeWeaponSlot.magSize > 0 ? hud.ammoInMag : 'WPN'}</span>
                </button>
                <button
                  onPointerDown={(e) => { e.stopPropagation(); onCycleWeapon(); }}
                  className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-[#0b0f17]/88 border border-white/20 text-slate-200 font-display text-[10px] font-bold touch-none active:scale-95"
                >
                  SWAP
                </button>
                <button
                  onPointerDown={(e) => { e.stopPropagation(); onThrowGrenade(); }}
                  className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-lime-600/90 border border-white/20 text-slate-950 font-display text-[10px] font-bold touch-none active:scale-95"
                >
                  GREN
                </button>
                <button
                  onPointerDown={(e) => { e.stopPropagation(); onReload(); }}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0b0f17]/88 border border-sky-400/50 text-sky-300 flex items-center justify-center touch-none active:scale-95"
                  aria-label="Reload"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex gap-1.5">
              <button
                onPointerDown={(e) => { e.stopPropagation(); onCycleCamera(); }}
                className="min-w-[46px] min-h-[46px] px-2.5 rounded-xl bg-[#0b0f17]/85 border border-white/20 text-amber-300 flex items-center justify-center touch-none active:scale-95"
                aria-label="Switch Camera"
              >
                <Camera className="w-5 h-5" />
              </button>
              <button
                onPointerDown={(e) => { e.stopPropagation(); onInteract(); }}
                className="min-w-[60px] min-h-[46px] px-2.5 rounded-xl bg-sky-500 text-slate-950 font-display text-[11px] font-bold touch-none active:scale-95"
              >
                Use
              </button>
              <button
                onPointerDown={(e) => { e.stopPropagation(); onEnterExit(); }}
                className="min-w-[60px] min-h-[46px] px-2.5 rounded-xl bg-amber-500 text-slate-950 font-display text-[11px] font-bold touch-none active:scale-95"
              >
                {hud.inVehicle ? 'Exit' : 'Enter'}
              </button>
            </div>

            <div className="flex gap-2">
              {hud.inVehicle ? (
                <>
                  <button
                    onPointerDown={(e) => { e.stopPropagation(); onTouch({ moveY: -1, handbrake: true }); }}
                    onPointerUp={(e) => { e.stopPropagation(); onTouch({ moveY: 0, handbrake: false }); }}
                    onPointerCancel={() => onTouch({ moveY: 0, handbrake: false })}
                    className="w-16 h-16 rounded-2xl bg-red-600/90 border border-white/20 text-white font-display text-xs font-bold touch-none active:scale-95"
                  >
                    BRAKE
                  </button>
                  <button
                    onPointerDown={(e) => { e.stopPropagation(); onTouch({ moveY: 1 }); }}
                    onPointerUp={(e) => { e.stopPropagation(); onTouch({ moveY: 0 }); }}
                    onPointerCancel={() => onTouch({ moveY: 0 })}
                    className="w-20 h-16 rounded-2xl bg-emerald-500 border border-white/20 text-slate-950 font-display text-sm font-bold touch-none active:scale-95"
                  >
                    GAS
                  </button>
                </>
              ) : (
                <>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const next = !touchAimToggle;
                      setTouchAimToggle(next);
                      onSetAiming(next);
                    }}
                    className={`w-14 h-14 rounded-2xl border font-display text-[11px] font-bold flex flex-col items-center justify-center touch-none active:scale-95 ${
                      touchAimToggle
                        ? 'bg-sky-500 border-white text-slate-950'
                        : 'bg-[#0b0f17]/88 border-white/25 text-sky-300'
                    }`}
                  >
                    <Crosshair className="w-5 h-5" />
                    <span className="text-[9px]">AIM</span>
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onFireTap();
                      onTouch({ fire: true });
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      onTouch({ fire: false });
                    }}
                    onPointerCancel={() => onTouch({ fire: false })}
                    className="w-16 h-16 rounded-2xl bg-red-600/95 border border-white/25 text-white font-display text-xs font-bold touch-none active:scale-95"
                  >
                    {hud.equippedWeaponId === 'fists' ? 'PUNCH' : 'FIRE'}
                  </button>
                  <button
                    onPointerDown={(e) => { e.stopPropagation(); onTouch({ jump: true }); }}
                    onPointerUp={(e) => { e.stopPropagation(); onTouch({ jump: false }); }}
                    onPointerCancel={() => onTouch({ jump: false })}
                    className="w-14 h-14 rounded-2xl bg-amber-500 border border-white/20 text-slate-950 font-display text-xs font-bold touch-none active:scale-95"
                  >
                    JUMP
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
