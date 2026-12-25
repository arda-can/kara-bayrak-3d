import { el, fmt } from './dom';
import { k } from './device';
import { namLevel, namTitle } from '../logic/crew';

export type NoteKind = 'info' | 'good' | 'bad';

/** Ekranın üstünde kısa süreli bildirimler. */
export class Notifications {
  private readonly root: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'notes', undefined, parent);
  }

  push(text: string, kind: NoteKind = 'info'): void {
    const n = el('div', `note ${kind}`, text, this.root);
    while (this.root.children.length > 5) this.root.firstElementChild?.remove();
    setTimeout(() => n.classList.add('out'), 3200);
    setTimeout(() => n.remove(), 3800);
  }

  clear(): void {
    this.root.replaceChildren();
  }
}

export interface HudData {
  gold: number;
  hp: number;
  maxHp: number;
  cargoUsed: number;
  cargoCap: number;
  sail: number;
  day: number;
  windDir: number;
  /** Geminin yönü (rüzgâr okunu ve kuzeyi ekrana göre döndürmek için). */
  heading: number;
  windMult: number;
  /** Kürekçiler rüzgârdan çok yürütüyor (karşı rüzgâr, kürekli gemi). */
  rowing?: boolean;
  /** 0..1: 1 = ateşe hazır. */
  reloadPort: number;
  reloadStarboard: number;
  hint: string;
  god: boolean;
  crew: number;
  maxCrew: number;
  nam: number;
  /** Seçili mühimmatın kısa adı. */
  ammo: string;
  /** Bu mühimmat için kalan barut; null = barut harcamaz. */
  powder: number | null;
  /** Hava simgesi. */
  sky: string;
}

const SAIL_NAMES = ['Dur', 'Yarım', 'Tam'];

export class Hud {
  readonly root: HTMLElement;
  private readonly gold: HTMLElement;
  private readonly hpFill: HTMLElement;
  private readonly hpLabel: HTMLElement;
  private readonly cargoFill: HTMLElement;
  private readonly cargoLabel: HTMLElement;
  private readonly sailPips: HTMLElement[] = [];
  private readonly sailLabel: HTMLElement;
  private readonly day: HTMLElement;
  private readonly dial: HTMLElement;
  private readonly windArrow: HTMLElement;
  private readonly windLabel: HTMLElement;
  private readonly reloadFill: Record<'port' | 'starboard', HTMLElement>;
  private readonly reloadBox: Record<'port' | 'starboard', HTMLElement>;
  private readonly hint: HTMLElement;
  private readonly stars: HTMLElement;
  private readonly crew: HTMLElement;
  private readonly ammo: HTMLElement;
  private lastText = new Map<HTMLElement, string>();

  constructor(parent: HTMLElement) {
    this.root = el('div', 'hud', undefined, parent);

    const tl = el('div', 'hud-tl panel', undefined, this.root);
    const goldRow = el('div', 'hud-row gold-row', undefined, tl);
    el('span', 'coin', undefined, goldRow);
    this.gold = el('span', 'gold-val', '0', goldRow);
    this.day = el('span', 'day', 'Gün 1', goldRow);

    const hp = el('div', 'bar hp', undefined, tl);
    this.hpFill = el('div', 'fill', undefined, hp);
    this.hpLabel = el('span', 'bar-label', '', hp);

    const cargo = el('div', 'bar cargo', undefined, tl);
    this.cargoFill = el('div', 'fill', undefined, cargo);
    this.cargoLabel = el('span', 'bar-label', '', cargo);

    const sailRow = el('div', 'hud-row sail-row', undefined, tl);
    el('span', 'dim', 'Yelken', sailRow);
    const pips = el('span', 'pips', undefined, sailRow);
    for (let i = 0; i < 2; i++) this.sailPips.push(el('i', 'pip', undefined, pips));
    this.sailLabel = el('span', '', 'Dur', sailRow);

    const crewRow = el('div', 'hud-row crew-row', undefined, tl);
    this.crew = el('span', '', '', crewRow);
    this.ammo = el('span', 'dim ammo', '', crewRow);
    // Nam seviyesi ve unvan
    this.stars = el('div', 'hud-row stars', '', tl);

    const bottom = el('div', 'hud-bottom', undefined, this.root);
    const mkReload = (key: string, name: string) => {
      const box = el('div', 'reload', undefined, bottom);
      const fill = el('div', 'fill', undefined, box);
      el('span', 'reload-label', `${key} · ${name}`, box);
      return { box, fill };
    };
    const port = mkReload('Q', 'İskele');
    const compass = el('div', 'compass', undefined, bottom);
    // Kadran ekranla birlikte döner: "K" her zaman gerçek kuzeyi gösterir
    this.dial = el('div', 'compass-dial', undefined, compass);
    el('span', 'compass-n', 'K', this.dial);
    this.windArrow = el('div', 'wind-arrow', undefined, compass);
    this.windLabel = el('div', 'wind-label', '', compass);
    const star = mkReload('E', 'Sancak');
    this.reloadFill = { port: port.fill, starboard: star.fill };
    this.reloadBox = { port: port.box, starboard: star.box };

    this.hint = el('div', 'hint', '', this.root);
  }

  setVisible(v: boolean): void {
    this.root.hidden = !v;
  }

  private text(e: HTMLElement, t: string): void {
    if (this.lastText.get(e) !== t) {
      this.lastText.set(e, t);
      e.textContent = t;
    }
  }

  update(d: HudData): void {
    this.text(this.gold, fmt(d.gold));
    this.text(this.day, `Gün ${d.day} ${d.sky}`);

    const hpFrac = d.maxHp > 0 ? d.hp / d.maxHp : 0;
    this.hpFill.style.width = `${Math.max(0, Math.min(1, hpFrac)) * 100}%`;
    this.hpFill.classList.toggle('low', hpFrac < 0.3);
    this.text(this.hpLabel, `Can ${Math.ceil(d.hp)} / ${d.maxHp}${d.god ? ' (ölümsüz)' : ''}`);

    const cFrac = d.cargoCap > 0 ? d.cargoUsed / d.cargoCap : 0;
    this.cargoFill.style.width = `${Math.min(1, cFrac) * 100}%`;
    this.cargoFill.classList.toggle('full', cFrac >= 1);
    this.text(this.cargoLabel, `Ambar ${d.cargoUsed} / ${d.cargoCap}`);

    this.sailPips.forEach((p, i) => p.classList.toggle('on', d.sail > i));
    this.text(this.sailLabel, SAIL_NAMES[d.sail] ?? '');

    // Ekranın üstü geminin gittiği yöndür. Ok rüzgârın estiği yönü, kadran kuzeyi gösterir.
    const hd = (d.heading * 180) / Math.PI;
    this.windArrow.style.transform = `rotate(${(hd - (d.windDir * 180) / Math.PI).toFixed(1)}deg)`;
    this.dial.style.transform = `rotate(${(hd - 180).toFixed(1)}deg)`;
    this.text(this.windLabel, `${d.rowing ? 'Kürek' : 'Rüzgâr'} %${Math.round(d.windMult * 100)}`);

    for (const side of ['port', 'starboard'] as const) {
      const v = side === 'port' ? d.reloadPort : d.reloadStarboard;
      this.reloadFill[side].style.width = `${Math.max(0, Math.min(1, v)) * 100}%`;
      this.reloadBox[side].classList.toggle('ready', v >= 1);
    }

    this.text(this.crew, `Tayfa ${d.crew}/${d.maxCrew}`);
    this.crew.classList.toggle('low', d.maxCrew > 0 && d.crew / d.maxCrew < 0.6);
    this.text(this.ammo, `${k('R · ', '')}${d.ammo}${d.powder === null ? '' : ` · Barut ${d.powder}`}`);
    this.ammo.classList.toggle('low', d.powder === 0);
    const lv = namLevel(d.nam);
    this.text(this.stars, `Nam ${lv} · ${namTitle(lv)}`);

    this.text(this.hint, d.hint);
    this.hint.classList.toggle('show', d.hint.length > 0);
  }
}
