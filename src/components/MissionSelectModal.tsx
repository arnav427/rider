import { ArrowLeft, Award, Play, Users } from 'lucide-react';
import { useState } from 'react';
import { MISSIONS, REGIONS } from '../game/data/world';
import type { GameModeId, MissionDef, MultiplayerLobbyState, SaveData } from '../game/types';

interface MissionSelectModalProps {
  save: SaveData;
  onStartMission: (mission: MissionDef, lobby?: MultiplayerLobbyState) => void;
  onClose: () => void;
}

const MODE_FILTERS: Array<{ id: GameModeId | 'all'; label: string }> = [
  { id: 'all', label: 'All Modes' },
  { id: 'freeroam', label: 'Free Roam' },
  { id: 'career', label: 'Career' },
  { id: 'city_race', label: 'City Race' },
  { id: 'highway_race', label: 'Highway Race' },
  { id: 'stunt', label: 'Stunts' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'time_trial', label: 'Time Trial' },
  { id: 'police_chase', label: 'Police Chase' },
  { id: 'traffic_challenge', label: 'Traffic' },
  { id: 'multiplayer', label: 'Rival Lobby' },
];

export function MissionSelectModal({ save, onStartMission, onClose }: MissionSelectModalProps) {
  const [filter, setFilter] = useState<GameModeId | 'all'>('all');
  const [roomCode, setRoomCode] = useState('INDIA-OPEN');
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');

  const visible = filter === 'all' ? MISSIONS : MISSIONS.filter((m) => m.mode === filter);

  return (
    <div className="fixed inset-0 z-40 bg-[#080b10]/94 flex flex-col p-4 sm:p-6 overflow-y-auto custom-scroll">
      <div className="max-w-6xl w-full mx-auto flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-white/15 hover:border-amber-400/60 text-sm text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <div>
              <h2 className="font-display text-2xl font-bold text-white">Game Modes & Missions</h2>
              <p className="text-xs text-slate-400">Choose from Free Roam, 5 Career Chapters, Racing, Stunts, Deliveries, Pursuit & Local Rival Lobby.</p>
            </div>
          </div>
          <div className="text-xs font-telemetry text-amber-400">
            ₹{save.coins.toLocaleString()} · Level {save.level}
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scroll">
          {MODE_FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                filter === f.id ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Mission Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-8">
          {visible.map((m) => {
            const done = save.completedMissions[m.id];
            const reg = REGIONS[m.region];
            const isMp = m.mode === 'multiplayer';
            return (
              <div
                key={m.id}
                className="bg-[#0d131d] border border-white/10 hover:border-amber-400/50 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-medium" style={{ color: reg.color }}>
                      {reg.name} · {m.difficulty}
                    </span>
                    {done && (
                      <span className="inline-flex items-center gap-1 text-amber-400 font-semibold capitalize">
                        <Award className="w-3.5 h-3.5" />
                        {done.medal}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-lg font-bold text-white leading-snug">{m.title}</h3>
                  <div className="text-xs text-amber-300/90 font-medium">{m.subtitle}</div>
                  <p className="text-xs text-slate-400 leading-relaxed">{m.description}</p>

                  {isMp && (
                    <div className="mt-2 bg-slate-950/70 border border-white/10 rounded-lg p-2.5 space-y-2 text-xs">
                      <div className="flex items-center gap-1.5 text-sky-300 font-medium">
                        <Users className="w-3.5 h-3.5" />
                        Local Browser Sync + AI Rivals
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={roomCode}
                          onChange={(e) => setRoomCode(e.target.value.toUpperCase().slice(0, 12))}
                          placeholder="ROOM CODE"
                          className="flex-1 bg-slate-900 border border-white/15 rounded px-2 py-1 text-white font-telemetry text-xs"
                        />
                        <select
                          value={difficulty}
                          onChange={(e) => setDifficulty(e.target.value as 'Easy' | 'Medium' | 'Hard')}
                          className="bg-slate-900 border border-white/15 rounded px-2 py-1 text-white text-xs"
                        >
                          <option value="Easy">Easy</option>
                          <option value="Medium">Medium</option>
                          <option value="Hard">Hard</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                  <div className="text-xs font-telemetry text-slate-300">
                    {m.rewardCoins > 0 ? (
                      <>
                        <span className="text-amber-400">₹{m.rewardCoins.toLocaleString()}</span> · +{m.rewardXp} XP
                      </>
                    ) : (
                      <span className="text-slate-400">Open Sandbox</span>
                    )}
                  </div>
                  <button
                    onClick={() =>
                      onStartMission(
                        m,
                        isMp ? { roomCode: roomCode || 'INDIA-OPEN', difficulty, trackId: m.id, connectedPeers: 1 } : undefined
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Start
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
