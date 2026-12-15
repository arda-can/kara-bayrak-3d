import * as THREE from 'three';
import { el } from './dom';

export interface BarEntry {
  id: number;
  name: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  /** Teslim olmuş gemi: bar yerine "TESLİM" etiketi de gösterilir. */
  surrendered: boolean;
  faction: string;
  /** Taraf etiketi (ör. "İspanyol · Ticaret") ve bayrak resmi. */
  tag?: string;
  flagUrl?: string;
  /** Oyuncuya tavrı: renk kodu. */
  stance?: 'hostile' | 'neutral' | 'friend';
  /** Can çubuğu gösterilsin mi (hasarsız gemilerde yalnızca etiket). */
  showBar?: boolean;
}

interface BarEl {
  root: HTMLElement;
  fill: HTMLElement;
  track: HTMLElement;
  label: HTMLElement;
  tag: HTMLElement;
  flag: HTMLImageElement;
  seen: boolean;
}

interface Pop {
  el: HTMLElement;
  x: number;
  y: number;
  z: number;
  life: number;
}

const v = new THREE.Vector3();

/** Gemilerin üstünde süzülen can çubukları ve hasar sayıları (ekran üstü katman). */
export class ShipBars {
  private readonly root: HTMLElement;
  private readonly bars = new Map<number, BarEl>();
  private pops: Pop[] = [];

  constructor(parent: HTMLElement) {
    this.root = el('div', 'bars', undefined, parent);
  }

  private project(cam: THREE.Camera, x: number, y: number, z: number): { sx: number; sy: number; ok: boolean } {
    v.set(x, y, z).project(cam);
    return {
      sx: (v.x * 0.5 + 0.5) * window.innerWidth,
      sy: (-v.y * 0.5 + 0.5) * window.innerHeight,
      ok: v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15,
    };
  }

  /** Hasar sayısı: dünyadaki bir noktada kısa süre yukarı süzülür. */
  pop(x: number, y: number, z: number, text: string, kind: 'dealt' | 'taken' | 'heal' = 'dealt'): void {
    const e = el('div', `dmg ${kind}`, text, this.root);
    this.pops.push({ el: e, x: x + (Math.random() - 0.5) * 6, y, z: z + (Math.random() - 0.5) * 6, life: 1.0 });
    while (this.pops.length > 24) this.pops.shift()!.el.remove();
  }

  update(cam: THREE.Camera, entries: BarEntry[], dt: number): void {
    for (const b of this.bars.values()) b.seen = false;
    for (const e of entries) {
      const p = this.project(cam, e.x, e.y, e.z);
      let b = this.bars.get(e.id);
      if (!b) {
        const root = el('div', 'shipbar', undefined, this.root);
        const tagRow = el('div', 'shipbar-tag', undefined, root);
        const flag = el('img', 'shipbar-flag', undefined, tagRow) as HTMLImageElement;
        const tag = el('span', undefined, '', tagRow);
        const label = el('div', 'shipbar-name', e.name, root);
        const track = el('div', 'shipbar-track', undefined, root);
        const fill = el('div', 'shipbar-fill', undefined, track);
        b = { root, fill, track, label, tag, flag, seen: true };
        this.bars.set(e.id, b);
      }
      b.seen = true;
      b.root.style.display = p.ok ? '' : 'none';
      if (!p.ok) continue;
      b.root.style.transform = `translate(${p.sx.toFixed(1)}px, ${p.sy.toFixed(1)}px) translate(-50%, -100%)`;
      const f = e.maxHp > 0 ? Math.max(0, Math.min(1, e.hp / e.maxHp)) : 0;
      b.fill.style.width = `${f * 100}%`;
      b.fill.className = `shipbar-fill ${f > 0.5 ? 'ok' : f > 0.25 ? 'warn' : 'bad'}`;
      const name = e.surrendered ? `🏳 ${e.name}` : e.name;
      if (b.label.textContent !== name) b.label.textContent = name;
      b.root.classList.toggle('surrendered', e.surrendered);
      b.root.dataset.faction = e.faction;
      b.root.dataset.stance = e.stance ?? '';
      const tag = e.tag ?? '';
      if (b.tag.textContent !== tag) b.tag.textContent = tag;
      if (e.flagUrl && b.flag.src !== e.flagUrl) b.flag.src = e.flagUrl;
      b.flag.hidden = !e.flagUrl;
      b.track.hidden = e.showBar === false;
    }
    for (const [id, b] of this.bars) {
      if (!b.seen) {
        b.root.remove();
        this.bars.delete(id);
      }
    }

    for (const pop of this.pops) {
      pop.life -= dt;
      const t = 1 - pop.life;
      const p = this.project(cam, pop.x, pop.y + t * 9, pop.z);
      pop.el.style.display = p.ok ? '' : 'none';
      pop.el.style.transform = `translate(${p.sx.toFixed(1)}px, ${p.sy.toFixed(1)}px) translate(-50%, -50%) scale(${(1.1 - t * 0.2).toFixed(2)})`;
      pop.el.style.opacity = String(Math.max(0, Math.min(1, pop.life * 2.2)));
    }
    if (this.pops.some((p) => p.life <= 0)) {
      this.pops = this.pops.filter((p) => {
        if (p.life > 0) return true;
        p.el.remove();
        return false;
      });
    }
  }

  clear(): void {
    this.root.replaceChildren();
    this.bars.clear();
    this.pops = [];
  }
}
