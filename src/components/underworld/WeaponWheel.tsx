import { useEffect, useState } from 'react';
import type { WeaponId, WeaponSlotHud } from '../../game/underworld/types';

interface WeaponWheelProps {
  weapons: WeaponSlotHud[];
  equippedId: WeaponId;
  onSelect: (id: WeaponId) => void;
  onClose: () => void;
}

export function WeaponIcon({ id, className = 'w-5 h-5' }: { id: WeaponId; className?: string }) {
  switch (id) {
    case 'fists':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M7 11V7a2 2 0 1 1 4 0v2m0-2a2 2 0 1 1 4 0v2m0-1a2 2 0 1 1 4 0v4a6 6 0 0 1-6 6h-2a5 5 0 0 1-5-5v-3a2 2 0 0 1 1-1.73z" />
        </svg>
      );
    case 'pistol':
    case 'revolver':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M3 8h16l2 2v2h-4l-1 2h-4l-1 5H7l1.5-7H3V8z" />
          {id === 'revolver' && <circle cx="10.5" cy="10.5" r="1.4" />}
        </svg>
      );
    case 'shotgun':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M2 10h19v2.2H11l-1.5 2H7l-1 3.5H3l1.2-4.8L2 12.2V10z" />
          <path d="M12 12.2h5v1.6h-5z" />
        </svg>
      );
    case 'smg':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M3 8h14v4h-3l-1 6h-2.5l1-6H8l-1.5 5H4l1.5-5H3V8z" />
          <path d="M17 9.5h4" />
        </svg>
      );
    case 'assault_rifle':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M2 9h20v2.5h-6l-1.5 5.5H12l1-5.5H9L7.5 16H5l1.5-4.5H2V9z" />
          <path d="M11 7h4v2h-4z" />
        </svg>
      );
    case 'sniper_rifle':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M1.5 11.5h21v2h-11l-1.5 4H7.5l1-4h-7v-2z" />
          <path d="M9 7.5h7v2.4H9z" />
        </svg>
      );
    case 'rpg':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M2 10h13l3 1.5-3 1.5H2V10z" />
          <path d="M18 11.5l4 0" />
          <path d="M7 13v4M11 13v3" />
        </svg>
      );
    case 'grenade':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <circle cx="12" cy="14" r="6" />
          <path d="M10 8V5h4v3M14 6l3 2" />
          <path d="M8.5 14h7M12 10.5v7" />
        </svg>
      );
    case 'sticky_bomb':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <rect x="4" y="8" width="16" height="10" rx="2" />
          <circle cx="15" cy="13" r="1.8" fill="currentColor" />
          <path d="M8 12h4M8 15h3" />
        </svg>
      );
  }
}

export function WeaponWheel({ weapons, equippedId, onSelect, onClose }: WeaponWheelProps) {
  const [hoveredId, setHoveredId] = useState<WeaponId>(equippedId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (weapons.length === 0) return;
      const curIdx = Math.max(0, weapons.findIndex((w) => w.id === hoveredId));
      if (e.code === 'ArrowRight' || e.code === 'ArrowDown') {
        e.preventDefault();
        const next = weapons[(curIdx + 1) % weapons.length];
        setHoveredId(next.id);
        onSelect(next.id);
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') {
        e.preventDefault();
        const next = weapons[(curIdx - 1 + weapons.length) % weapons.length];
        setHoveredId(next.id);
        onSelect(next.id);
      } else if (e.code === 'Enter') {
        e.preventDefault();
        onSelect(hoveredId);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hoveredId, onClose, onSelect, weapons]);

  const active = weapons.find((w) => w.id === hoveredId) ?? weapons.find((w) => w.id === equippedId) ?? weapons[0];
  const radius = 136;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#06090f]/75"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-[340px] h-[340px] sm:w-[372px] sm:h-[372px] flex items-center justify-center">
        {/* Outer Ring SVG */}
        <svg viewBox="0 0 360 360" className="absolute inset-0 w-full h-full pointer-events-none">
          <circle cx="180" cy="180" r="168" fill="rgba(11, 15, 23, 0.88)" stroke="rgba(255,255,255,0.16)" strokeWidth="2" />
          <circle cx="180" cy="180" r="76" fill="rgba(8, 11, 16, 0.96)" stroke="rgba(245,158,11,0.55)" strokeWidth="2" />
        </svg>

        {/* Center Readout */}
        <div className="relative z-10 w-36 text-center px-2 pointer-events-none">
          <div className="text-[10px] font-telemetry tracking-widest text-amber-400">
            SLOT {active.keySlot}
          </div>
          <div className="font-display text-sm font-bold text-white leading-tight mt-0.5">{active.shortName}</div>
          <div className="text-[11px] font-telemetry text-slate-300 mt-1">
            {active.magSize === 0 ? 'MELEE' : `${active.mag} / ${active.reserve}`}
          </div>
          <div className="text-[9px] text-slate-400 mt-1">Click or release TAB</div>
        </div>

        {/* Radial Weapon Slots */}
        {weapons.map((w, idx) => {
          const angle = (idx / weapons.length) * Math.PI * 2 - Math.PI / 2;
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          const isSelected = w.id === equippedId;
          const isHovered = w.id === hoveredId;

          return (
            <button
              key={w.id}
              onMouseEnter={() => setHoveredId(w.id)}
              onFocus={() => setHoveredId(w.id)}
              onClick={() => {
                onSelect(w.id);
                onClose();
              }}
              style={{ transform: `translate(${x}px, ${y}px)` }}
              className={`absolute w-16 h-16 sm:w-[68px] sm:h-[68px] rounded-full border-2 flex flex-col items-center justify-center transition-transform ${
                isSelected || isHovered
                  ? 'bg-amber-500/25 border-amber-400 text-white scale-110 shadow-lg'
                  : 'bg-[#101826]/95 border-white/15 text-slate-300 hover:border-amber-400/70'
              }`}
              aria-label={`Select ${w.name}`}
            >
              <span className="absolute top-0.5 text-[8px] font-telemetry text-amber-300/80">{w.keySlot}</span>
              <WeaponIcon id={w.id} className="w-5 h-5" />
              <span className="text-[9px] font-telemetry font-bold mt-0.5 leading-none">
                {w.magSize === 0 ? 'INF' : `${w.mag}/${w.reserve}`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
