export type NpcRosterRole = 'civilian' | 'police';

export interface NpcRosterEntry {
  id: string;
  name: string;
  model: NpcModelFile;
  role: NpcRosterRole;
}

export const NPC_MODEL_BASE_URL = '/assets/characters/npc/';

export const NPC_MODEL_FILES = [
  'npc_f1_casual.glb',
  'npc_f2_tracksuit.glb',
  'npc_f3_business.glb',
  'npc_f4_biker.glb',
  'npc_m1_worker.glb',
  'npc_m2_hoodie.glb',
  'npc_m3_street.glb',
  'npc_police.glb',
] as const;

export type NpcModelFile = (typeof NPC_MODEL_FILES)[number];

export function getNpcModelUrl(model: NpcModelFile): string {
  return `${NPC_MODEL_BASE_URL}${model}`;
}

export const NPC_MODEL_URLS: string[] = NPC_MODEL_FILES.map(getNpcModelUrl);

/**
 * Exact 40-entry roster supplied via npc_roster.json.
 * Every NPC retains a unique id and name even when appearance models repeat.
 * Only role "police" uses police behaviour.
 */
export const NPC_ROSTER: readonly NpcRosterEntry[] = [
  { id: 'npc_001', name: 'Kiran Yadav', model: 'npc_f1_casual.glb', role: 'civilian' },
  { id: 'npc_002', name: 'Nisha Kapoor', model: 'npc_f1_casual.glb', role: 'civilian' },
  { id: 'npc_003', name: 'Priya Sen', model: 'npc_f1_casual.glb', role: 'civilian' },
  { id: 'npc_004', name: 'Zoya Sharma', model: 'npc_f1_casual.glb', role: 'civilian' },
  { id: 'npc_005', name: 'Isha Verma', model: 'npc_f1_casual.glb', role: 'civilian' },
  { id: 'npc_006', name: 'Riya Sen', model: 'npc_f2_tracksuit.glb', role: 'civilian' },
  { id: 'npc_007', name: 'Anjali Gupta', model: 'npc_f2_tracksuit.glb', role: 'civilian' },
  { id: 'npc_008', name: 'Maya Kapoor', model: 'npc_f2_tracksuit.glb', role: 'civilian' },
  { id: 'npc_009', name: 'Meera Joshi', model: 'npc_f2_tracksuit.glb', role: 'civilian' },
  { id: 'npc_010', name: 'Neha Sharma', model: 'npc_f2_tracksuit.glb', role: 'civilian' },
  { id: 'npc_011', name: 'Tara Iyer', model: 'npc_f3_business.glb', role: 'civilian' },
  { id: 'npc_012', name: 'Aditi Khan', model: 'npc_f3_business.glb', role: 'civilian' },
  { id: 'npc_013', name: 'Divya Khan', model: 'npc_f3_business.glb', role: 'civilian' },
  { id: 'npc_014', name: 'Sneha Verma', model: 'npc_f3_business.glb', role: 'civilian' },
  { id: 'npc_015', name: 'Kavya Joshi', model: 'npc_f3_business.glb', role: 'civilian' },
  { id: 'npc_016', name: 'Farah Sen', model: 'npc_f4_biker.glb', role: 'civilian' },
  { id: 'npc_017', name: 'Sara Khan', model: 'npc_f4_biker.glb', role: 'civilian' },
  { id: 'npc_018', name: 'Ananya Sharma', model: 'npc_f4_biker.glb', role: 'civilian' },
  { id: 'npc_019', name: 'Pooja Gupta', model: 'npc_f4_biker.glb', role: 'civilian' },
  { id: 'npc_020', name: 'Leena Khan', model: 'npc_f4_biker.glb', role: 'civilian' },
  { id: 'npc_021', name: 'Suresh Mishra', model: 'npc_m1_worker.glb', role: 'civilian' },
  { id: 'npc_022', name: 'Rohan Kapoor', model: 'npc_m1_worker.glb', role: 'civilian' },
  { id: 'npc_023', name: 'Harsh Gupta', model: 'npc_m1_worker.glb', role: 'civilian' },
  { id: 'npc_024', name: 'Aman Gupta', model: 'npc_m1_worker.glb', role: 'civilian' },
  { id: 'npc_025', name: 'Nikhil Yadav', model: 'npc_m1_worker.glb', role: 'civilian' },
  { id: 'npc_026', name: 'Rahul Mishra', model: 'npc_m2_hoodie.glb', role: 'civilian' },
  { id: 'npc_027', name: 'Faiz Khan', model: 'npc_m2_hoodie.glb', role: 'civilian' },
  { id: 'npc_028', name: 'Sameer Yadav', model: 'npc_m2_hoodie.glb', role: 'civilian' },
  { id: 'npc_029', name: 'Karan Mishra', model: 'npc_m2_hoodie.glb', role: 'civilian' },
  { id: 'npc_030', name: 'Dev Joshi', model: 'npc_m2_hoodie.glb', role: 'civilian' },
  { id: 'npc_031', name: 'Varun Sharma', model: 'npc_m3_street.glb', role: 'civilian' },
  { id: 'npc_032', name: 'Tarun Mishra', model: 'npc_m3_street.glb', role: 'civilian' },
  { id: 'npc_033', name: 'Vikram Yadav', model: 'npc_m3_street.glb', role: 'civilian' },
  { id: 'npc_034', name: 'Manoj Yadav', model: 'npc_m3_street.glb', role: 'civilian' },
  { id: 'npc_035', name: 'Yash Mishra', model: 'npc_m3_street.glb', role: 'civilian' },
  { id: 'npc_036', name: 'Officer Khan', model: 'npc_police.glb', role: 'police' },
  { id: 'npc_037', name: 'Officer Rao', model: 'npc_police.glb', role: 'police' },
  { id: 'npc_038', name: 'Officer Gill', model: 'npc_police.glb', role: 'police' },
  { id: 'npc_039', name: 'Officer Das', model: 'npc_police.glb', role: 'police' },
  { id: 'npc_040', name: 'Officer Singh', model: 'npc_police.glb', role: 'police' },
] as const;

export const NPC_CIVILIAN_ROSTER: NpcRosterEntry[] = NPC_ROSTER.filter((e) => e.role === 'civilian');
export const NPC_POLICE_ROSTER: NpcRosterEntry[] = NPC_ROSTER.filter((e) => e.role === 'police');

/**
 * Picks a sequence of roster entries where NO two adjacent entries share the same GLB model
 * (and every entry has a unique roster id & name).
 */
export function pickDistinctRosterSequence(
  source: readonly NpcRosterEntry[],
  count: number,
  disallowedPrevModel?: NpcModelFile
): NpcRosterEntry[] {
  const result: NpcRosterEntry[] = [];
  const usedIds = new Set<string>();
  let lastModel: NpcModelFile | undefined = disallowedPrevModel;

  for (let i = 0; i < count; i++) {
    const candidates = source.filter((e) => !usedIds.has(e.id) && e.model !== lastModel);
    const pool = candidates.length > 0 ? candidates : source.filter((e) => !usedIds.has(e.id));
    if (pool.length === 0) break;
    // Spread picks across models by cycling offset rather than taking consecutive entries from the same model
    const byModel = new Map<NpcModelFile, NpcRosterEntry[]>();
    for (const c of pool) {
      let arr = byModel.get(c.model);
      if (!arr) {
        arr = [];
        byModel.set(c.model, arr);
      }
      arr.push(c);
    }
    const modelKeys = [...byModel.keys()];
    const pickModel = modelKeys[i % modelKeys.length];
    const picked = byModel.get(pickModel)![0];
    result.push(picked);
    usedIds.add(picked.id);
    lastModel = picked.model;
  }
  return result;
}

/**
 * Picks a replacement roster entry for respawn after 20 s:
 * guarantees a DIFFERENT id and name from `previousId`/`previousName`
 * and avoids repeating models currently standing nearby.
 */
export function pickReplacementRosterEntry(
  previousId: string,
  previousName: string,
  activeIds: Set<string>,
  preferredRole?: NpcRosterRole,
  nearbyModels?: Set<NpcModelFile>
): NpcRosterEntry {
  const rolePool = preferredRole
    ? NPC_ROSTER.filter((e) => e.role === preferredRole)
    : NPC_ROSTER;
  const base = rolePool.filter((e) => e.id !== previousId && e.name !== previousName);
  const unused = base.filter((e) => !activeIds.has(e.id));
  const pool = unused.length > 0 ? unused : base.length > 0 ? base : [...NPC_ROSTER];

  if (nearbyModels && nearbyModels.size > 0) {
    const distinctModel = pool.filter((e) => !nearbyModels.has(e.model));
    if (distinctModel.length > 0) {
      return distinctModel[Math.floor(Math.random() * distinctModel.length)];
    }
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Picks a roster entry by model/role avoiding duplicate nearby appearances.
 */
export function findRosterEntryById(id: string): NpcRosterEntry | undefined {
  return NPC_ROSTER.find((e) => e.id === id);
}
