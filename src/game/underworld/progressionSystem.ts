export interface GangRank {
  level: number;
  title: string;
  minRep: number;
  maxCrew: number;
  payoutBonusPct: number;
  color: string;
  perks: string;
}

export const GANG_RANKS: GangRank[] = [
  {
    level: 1,
    title: 'Beginner',
    minRep: 0,
    maxCrew: 1,
    payoutBonusPct: 0,
    color: '#94a3b8',
    perks: 'Starter safehouse & basic garage access.',
  },
  {
    level: 2,
    title: 'Street Rider',
    minRep: 250,
    maxCrew: 2,
    payoutBonusPct: 10,
    color: '#38bdf8',
    perks: '+10% mission cash & recruit up to 2 crew members.',
  },
  {
    level: 3,
    title: 'Local Gangster',
    minRep: 750,
    maxCrew: 3,
    payoutBonusPct: 20,
    color: '#f59e0b',
    perks: '+20% mission cash & territory tribute bonuses.',
  },
  {
    level: 4,
    title: 'Gang Leader',
    minRep: 1650,
    maxCrew: 4,
    payoutBonusPct: 35,
    color: '#f97316',
    perks: '+35% mission cash & armored syndicate backup.',
  },
  {
    level: 5,
    title: 'Underworld Boss',
    minRep: 3200,
    maxCrew: 5,
    payoutBonusPct: 50,
    color: '#ef4444',
    perks: '+50% mission cash & maximum crew command.',
  },
];

export interface GangRankProgress {
  current: GangRank;
  next: GangRank | null;
  progressPct: number;
  repToNext: number;
}

export function getGangRankProgress(reputation: number): GangRankProgress {
  const rep = Math.max(0, reputation);
  let idx = 0;
  for (let i = 0; i < GANG_RANKS.length; i++) {
    if (rep >= GANG_RANKS[i].minRep) idx = i;
  }
  const current = GANG_RANKS[idx];
  const next = GANG_RANKS[idx + 1] ?? null;
  if (!next) {
    return { current, next: null, progressPct: 100, repToNext: 0 };
  }
  const span = Math.max(1, next.minRep - current.minRep);
  const progressPct = Math.min(100, Math.max(0, ((rep - current.minRep) / span) * 100));
  return {
    current,
    next,
    progressPct,
    repToNext: Math.max(0, next.minRep - rep),
  };
}

export const CREW_RECRUIT_COST = 2500;

export interface TerritoryDef {
  id: string;
  name: string;
  district: string;
  x: number;
  z: number;
  color: string;
  requiredRep: number;
  incomePerMin: number;
}

export const TERRITORIES: TerritoryDef[] = [
  { id: 't_mansion', name: 'Mansion Quarter', district: 'Arjun Luxury Mansion', x: -112, z: 100, color: '#f59e0b', requiredRep: 0, incomePerMin: 250 },
  { id: 't_station', name: 'Station Concourse', district: 'Raven Central Station', x: 24, z: -26, color: '#38bdf8', requiredRep: 250, incomePerMin: 500 },
  { id: 't_cobra', name: 'Red Cobra Strip', district: 'Parking Plaza', x: 112, z: 0, color: '#f43f5e', requiredRep: 650, incomePerMin: 850 },
  { id: 't_industrial', name: 'Industrial Block', district: 'Industrial Zone', x: 140, z: -112, color: '#fb923c', requiredRep: 1200, incomePerMin: 1200 },
  { id: 't_downtown', name: 'Downtown Towers', district: 'Downtown Raven City', x: 0, z: -112, color: '#22c55e', requiredRep: 2000, incomePerMin: 1700 },
];
