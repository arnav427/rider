import { ArrowLeft, Navigation } from 'lucide-react';
import { LANDMARKS, RAMPS, REGION_LIST } from '../game/data/world';
import type { HudSnapshot } from '../game/types';

interface WorldMapModalProps {
  hud: HudSnapshot;
  onFastTravel: (x: number, z: number, heading?: number) => void;
  onClose: () => void;
}

export function WorldMapModal({ hud, onFastTravel, onClose }: WorldMapModalProps) {
  const mapSize = 540;
  const worldSpan = 1360; // -680..+680
  const toSvg = (x: number, z: number) => ({
    cx: ((x + worldSpan / 2) / worldSpan) * mapSize,
    cy: ((z + worldSpan / 2) / worldSpan) * mapSize,
  });

  const playerPt = toSvg(hud.playerX, hud.playerZ);

  return (
    <div className="fixed inset-0 z-40 bg-[#080b10]/94 flex flex-col p-4 sm:p-6 overflow-y-auto custom-scroll">
      <div className="max-w-6xl w-full mx-auto flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-400/60 text-sm text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <div>
              <h2 className="font-display text-2xl font-bold text-white">Open-World Map of India</h2>
              <p className="text-xs text-slate-400">Select any region or landmark to fast travel immediately.</p>
            </div>
          </div>
          <div className="hidden sm:block text-xs text-slate-300 font-telemetry">
            Current: <span className="text-amber-400">{hud.regionName}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* SVG Interactive Map */}
          <div className="lg:col-span-7 bg-[#0c111a] border border-white/15 rounded-xl p-3 flex items-center justify-center">
            <svg viewBox={`0 0 ${mapSize} ${mapSize}`} className="w-full max-w-[520px] aspect-square rounded-lg bg-[#0e1520]">
              {/* Regions */}
              {REGION_LIST.map((r) => {
                const pt = toSvg(r.center.x, r.center.z);
                const rad = (r.radius / worldSpan) * mapSize;
                return (
                  <g key={r.id} className="cursor-pointer" onClick={() => onFastTravel(r.spawn.x, r.spawn.z, r.spawn.heading)}>
                    <circle cx={pt.cx} cy={pt.cy} r={rad} fill={`${r.color}22`} stroke={`${r.color}70`} strokeWidth={1.5} />
                    <text
                      x={pt.cx}
                      y={pt.cy - 6}
                      textAnchor="middle"
                      fill={r.color}
                      fontSize="12"
                      fontWeight="700"
                      fontFamily="Chakra Petch, sans-serif"
                    >
                      {r.name}
                    </text>
                  </g>
                );
              })}

              {/* Roads */}
              <g stroke="#64748b" strokeLinecap="round" fill="none">
                <line x1={toSvg(0, -620).cx} y1={toSvg(0, -620).cy} x2={toSvg(0, 420).cx} y2={toSvg(0, 420).cy} strokeWidth={8} />
                <line x1={toSvg(-140, 0).cx} y1={toSvg(-140, 0).cy} x2={toSvg(520, 0).cx} y2={toSvg(520, 0).cy} strokeWidth={5} />
                <line x1={toSvg(-110, -140).cx} y1={toSvg(-110, -140).cy} x2={toSvg(-110, 140).cx} y2={toSvg(-110, 140).cy} strokeWidth={4.5} stroke="#38bdf8" />
                <line x1={toSvg(110, -140).cx} y1={toSvg(110, -140).cy} x2={toSvg(110, 140).cx} y2={toSvg(110, 140).cy} strokeWidth={4.5} />
                <line x1={toSvg(-140, -110).cx} y1={toSvg(-140, -110).cy} x2={toSvg(140, -110).cx} y2={toSvg(140, -110).cy} strokeWidth={4.5} />
                <line x1={toSvg(-140, 110).cx} y1={toSvg(-140, 110).cy} x2={toSvg(140, 110).cx} y2={toSvg(140, 110).cy} strokeWidth={4.5} />
                <line x1={toSvg(0, 0).cx} y1={toSvg(0, 0).cy} x2={toSvg(460, 460).cx} y2={toSvg(460, 460).cy} strokeWidth={5.5} stroke="#d4a373" />
                <circle cx={toSvg(-350, -320).cx} cy={toSvg(-350, -320).cy} r={(125 / worldSpan) * mapSize} stroke="#a78bfa" strokeWidth={4.5} />
              </g>

              {/* Jump Ramps */}
              {RAMPS.map((rm, idx) => {
                const pt = toSvg(rm.x, rm.z);
                return <circle key={idx} cx={pt.cx} cy={pt.cy} r={3.2} fill="#fb923c" />;
              })}

              {/* Landmarks */}
              {LANDMARKS.map((lm) => {
                const pt = toSvg(lm.x, lm.z);
                const col = lm.type === 'garage' ? '#38bdf8' : lm.type === 'petrol' ? '#f59e0b' : '#e2e8f0';
                return (
                  <g
                    key={lm.id}
                    className="cursor-pointer"
                    onClick={() => onFastTravel(lm.x, lm.z + (lm.type === 'garage' ? 14 : 10), 0)}
                  >
                    <circle cx={pt.cx} cy={pt.cy} r={5.5} fill={col} stroke="#080b10" strokeWidth={1.5} />
                  </g>
                );
              })}

              {/* Player Marker */}
              <g transform={`translate(${playerPt.cx}, ${playerPt.cy}) rotate(${(-hud.playerHeading * 180) / Math.PI})`}>
                <polygon points="0,-9 6,7 0,3 -6,7" fill="#ffffff" stroke="#f59e0b" strokeWidth={1.8} />
              </g>
            </svg>
          </div>

          {/* Regions & Fast Travel List */}
          <div className="lg:col-span-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-300 tracking-wide">Five Seamless Regions</h3>
            {REGION_LIST.map((r) => (
              <button
                key={r.id}
                onClick={() => onFastTravel(r.spawn.x, r.spawn.z, r.spawn.heading)}
                className="w-full text-left bg-[#0d131d] border border-white/10 hover:border-amber-400/60 rounded-xl p-3.5 flex items-center justify-between gap-3 transition-colors"
              >
                <div>
                  <div className="font-display text-base font-bold text-white flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: r.color }} />
                    {r.name}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">{r.tagline}</p>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
                  <Navigation className="w-3.5 h-3.5" />
                  Go
                </span>
              </button>
            ))}

            <div className="pt-2 border-t border-white/10 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-400" /> Garage
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400" /> Petrol Pump
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-orange-400" /> Jump Ramp
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-white" /> Your Bike
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
