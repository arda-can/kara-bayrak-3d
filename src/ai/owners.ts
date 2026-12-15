import { ENEMIES, type EnemyBehavior, type EnemyDef } from '../data/enemies';
import { GROUPS, GROUP_IDS, STATES, STATE_IDS, type GroupId, type OwnerId, type StateId } from '../data/factions';
import { ISLANDS } from '../data/islands';
import { merchantsFear } from '../logic/crew';
import { pickWeighted, type Rng } from '../logic/rng';
import { navyHunts, type Relations } from '../logic/relations';

/** Hangi devletin/grubun gemisi nerede dolaşır: sahibin limanlarına yakınlık ağırlığı. Saf, test edilir. */

export type Category = 'merchant' | 'navy' | 'corsair';

const NEAR = 2200;

function proximity(x: number, z: number, px: number, pz: number): number {
  const d = Math.hypot(x - px, z - pz);
  return Math.exp(-d / NEAR);
}

const PORTS_BY_STATE = new Map<StateId, { x: number; z: number }[]>();
for (const s of STATE_IDS) PORTS_BY_STATE.set(s, ISLANDS.filter((i) => i.owner === s));

export function stateWeight(s: StateId, x: number, z: number, cat: 'merchant' | 'navy'): number {
  const ports = PORTS_BY_STATE.get(s) ?? [];
  let w = 0;
  for (const p of ports) w += proximity(x, z, p.x, p.z);
  return (w + 0.01) * (cat === 'merchant' ? STATES[s].trade : STATES[s].navy);
}

export function groupWeight(g: GroupId, x: number, z: number, joined: GroupId | null): number {
  const def = GROUPS[g];
  const home = ISLANDS.find((i) => i.id === def.home);
  if (!home) return 0;
  const base = g === joined && def.weight === 0 ? 0.8 : def.weight;
  return base * (proximity(x, z, home.x, home.z) + 0.02);
}

export function pickOwner(rng: Rng, cat: Category, x: number, z: number, joined: GroupId | null): OwnerId {
  if (cat === 'corsair') return pickWeighted(rng, GROUP_IDS, (g) => groupWeight(g, x, z, joined));
  const pool = cat === 'navy' ? STATE_IDS.filter((s) => STATES[s].navy > 0.2) : STATE_IDS;
  return pickWeighted(rng, pool, (s) => stateWeight(s, x, z, cat));
}

export function pickTemplate(rng: Rng, cat: Category, progress: number): EnemyDef {
  switch (cat) {
    case 'merchant':
      return pickWeighted(rng, [ENEMIES.merchantSloop, ENEMIES.merchantTartane, ENEMIES.merchantGalleon, ENEMIES.merchantCarrack], (d) => d.spawnWeight);
    case 'navy': {
      // Fırkateynler ilerleyen oyunda belirir; kadırgalar kürekle her rüzgârda devriye gezer
      if (progress >= 6 && rng() < 0.3) return ENEMIES.navyFrigate;
      return rng() < 0.35 ? ENEMIES.navyGalley : ENEMIES.navyPatrol;
    }
    case 'corsair': {
      const r = rng();
      return r < 0.45 ? ENEMIES.corsairGalliot : r < 0.7 ? ENEMIES.corsairPolaka : ENEMIES.rivalPirate;
    }
  }
}

/** Sahibe ve ilişkilere göre geminin davranışı. */
export function behaviorFor(cat: Category, owner: OwnerId, rel: Relations, joined: GroupId | null, namLv: number): EnemyBehavior {
  switch (cat) {
    case 'merchant':
      // Dost bayraktan tüccar kaçmaz
      return rel[owner] >= 50 ? 'retaliate' : 'flee';
    case 'navy':
      return navyHunts(rel, owner) ? 'hunt' : 'retaliate';
    case 'corsair': {
      const g = GROUPS[owner as GroupId];
      if (owner === joined) return 'retaliate';
      // Saldırgan gruplar: senden korkmayacak kadar düşük namdaysan veya araları kötüyse saldırır
      if (g.aggressive && (rel[owner] < 20 || !merchantsFear(namLv))) return 'aggressive';
      return 'retaliate';
    }
  }
}

export function shipName(def: EnemyDef, owner: OwnerId): string {
  const st = (STATES as Record<string, { adj: string }>)[owner];
  if (st) return `${st.adj} ${def.name}`;
  return `${GROUPS[owner as GroupId].short} ${def.name}`;
}
