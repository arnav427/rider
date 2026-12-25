import type { SaveData } from './types';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCash: number;
  rewardRep: number;
  progress: (save: SaveData) => { current: number; target: number };
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'ach_first_mission',
    title: 'First Contract',
    description: 'Complete your first underworld mission.',
    rewardCash: 1500,
    rewardRep: 80,
    progress: (s) => ({ current: Math.min(1, s.stats.missionsDone), target: 1 }),
  },
  {
    id: 'ach_mission_pro',
    title: 'Syndicate Specialist',
    description: 'Complete 5 missions across the city.',
    rewardCash: 6500,
    rewardRep: 260,
    progress: (s) => ({ current: Math.min(5, s.stats.missionsDone), target: 5 }),
  },
  {
    id: 'ach_collector',
    title: 'Garage Collector',
    description: 'Own 10 or more vehicles in your garage.',
    rewardCash: 8000,
    rewardRep: 300,
    progress: (s) => ({ current: Math.min(10, s.ownedVehicles.length), target: 10 }),
  },
  {
    id: 'ach_speed_demon',
    title: 'NH-44 Speed Demon',
    description: 'Hit 220 km/h on any motorcycle or car.',
    rewardCash: 4000,
    rewardRep: 180,
    progress: (s) => ({ current: Math.min(220, Math.round(s.stats.topSpeedKmh)), target: 220 }),
  },
  {
    id: 'ach_escape_artist',
    title: 'Ghost of the City',
    description: 'Evade police pursuits 3 times.',
    rewardCash: 5000,
    rewardRep: 220,
    progress: (s) => ({ current: Math.min(3, s.stats.escapes), target: 3 }),
  },
  {
    id: 'ach_brawler',
    title: 'Street Enforcer',
    description: 'Knock out 10 rivals or hostile NPCs.',
    rewardCash: 3500,
    rewardRep: 150,
    progress: (s) => ({ current: Math.min(10, s.stats.knockouts), target: 10 }),
  },
  {
    id: 'ach_mogul',
    title: 'Real Estate Mogul',
    description: 'Purchase 3 properties across the region.',
    rewardCash: 9000,
    rewardRep: 340,
    progress: (s) => ({ current: Math.min(3, s.ownedProperties.length), target: 3 }),
  },
  {
    id: 'ach_road_trip',
    title: 'Open World Explorer',
    description: 'Travel 15 km across city, village, and highway.',
    rewardCash: 4500,
    rewardRep: 200,
    progress: (s) => ({ current: Math.min(15, Number(s.stats.distanceKm.toFixed(1))), target: 15 }),
  },
];
