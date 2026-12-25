import { RELICS, RELIC_IDS } from '../data/relics';
import { STORY } from '../data/story';
import type { PlayerState } from '../logic/player';
import { MAX_CONTRACTS, contractText, contractTitle, currentChapter, goalText, type Contract } from '../logic/quests';
import { MAP_PIECES } from '../logic/treasure';
import { SHIPS } from '../data/ships';
import { namLevel } from '../logic/crew';
import { FLEET_MIN_LEVEL, fleetSlots } from '../logic/fleet';
import { device } from './device';
import { button, el, fmt } from './dom';

// ---------------------------------------------------------------- hedef göstergesi

export interface TrackerData {
  icon: string;
  title: string;
  text: string;
  /** Hedefe uzaklık (deniz mili); null = yönü olmayan hedef. */
  miles: number | null;
  /** Ekrana göre yön (radyan, saat yönü artı; 0 = ileri). */
  angle: number;
  /** 0..1 ilerleme çubuğu; null = gösterme. */
  progress: number | null;
}

/** Sol sütunda, durum kutusunun altında: şimdi ne yapıyorum, ne tarafta, kaç mil. Dokununca defter açılır. */
export class Tracker {
  private readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;
  private readonly nav: HTMLElement;
  private readonly arrow: HTMLElement;
  private readonly miles: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly fill: HTMLElement;
  private last = '';

  constructor(parent: HTMLElement, onOpen: () => void) {
    this.root = el('div', 'tracker panel', undefined, parent);
    this.root.hidden = true;
    this.root.setAttribute('role', 'button');
    this.root.setAttribute('aria-label', 'Kaptan defterini aç');
    this.root.addEventListener('click', onOpen);
    const head = el('div', 'tracker-head', undefined, this.root);
    this.title = el('div', 'tracker-title', '', head);
    this.nav = el('div', 'tracker-nav', undefined, head);
    this.arrow = el('span', 'tracker-arrow', '▲', this.nav);
    this.miles = el('span', 'tracker-miles', '', this.nav);
    this.text = el('div', 'tracker-text', '', this.root);
    this.bar = el('div', 'tracker-bar', undefined, this.root);
    this.fill = el('i', undefined, undefined, this.bar);
    el('span', 'tracker-key hide-touch', 'J: defter', this.root);
  }

  update(d: TrackerData | null): void {
    this.root.hidden = !d;
    if (!d) return;
    const key = `${d.icon}|${d.title}|${d.text}`;
    if (key !== this.last) {
      // Hedef değişince kısa vurgu
      if (this.last && !this.last.startsWith(`${d.icon}|${d.title}|`)) {
        this.root.classList.remove('flash');
        void this.root.offsetWidth;
        this.root.classList.add('flash');
      }
      this.last = key;
      this.title.textContent = `${d.icon} ${d.title}`;
      this.text.textContent = d.text;
    }
    this.nav.hidden = d.miles === null;
    if (d.miles !== null) {
      this.arrow.style.transform = `rotate(${((d.angle * 180) / Math.PI).toFixed(0)}deg)`;
      const m = `${d.miles} mil`;
      if (this.miles.textContent !== m) this.miles.textContent = m;
    }
    this.bar.hidden = d.progress === null;
    if (d.progress !== null) this.fill.style.width = `${Math.round(Math.max(0, Math.min(1, d.progress)) * 100)}%`;
  }
}

// ---------------------------------------------------------------- mektup

export interface Letter {
  kicker: string;
  title: string;
  speaker: string;
  text: string;
  goal?: string;
}

/** Okunacak kadar uzun, unutulmayacak kadar kısa. */
const LETTER_SEC = 22;

/** Hikâye mektubu: oyunu durdurmadan sol sütunda açılır; okununca ya da süresi dolunca kapanır. */
export class LetterCard {
  private readonly root: HTMLElement;
  private readonly card: HTMLElement;
  private left = 0;
  private open = false;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'letter', undefined, parent);
    this.card = el('div', 'parchment', undefined, this.root);
    this.root.hidden = true;
  }

  get visible(): boolean {
    return this.open;
  }

  show(l: Letter): void {
    this.open = true;
    this.left = LETTER_SEC;
    this.card.replaceChildren();
    el('div', 'letter-kicker', l.kicker, this.card);
    el('h3', 'letter-title', l.title, this.card);
    el('p', 'letter-text', l.text, this.card);
    el('div', 'letter-from', l.speaker, this.card);
    if (l.goal) el('div', 'letter-goal', l.goal, this.card);
    button('Anlaşıldı', () => this.hide(), 'btn small primary', this.card);
  }

  hide(): void {
    this.open = false;
    this.root.hidden = true;
  }

  /** Süre yalnızca mektup gerçekten görünürken işler. */
  frame(dt: number, canShow: boolean): void {
    this.root.hidden = !this.open || !canShow;
    if (this.root.hidden) return;
    this.left -= dt;
    if (this.left <= 0) this.hide();
  }
}

// ---------------------------------------------------------------- kaptan defteri

export interface JournalApi {
  player(): PlayerState;
  close(): void;
  /** İzlenen hedef değişti ya da ilan bırakıldı. */
  track(id: string): void;
  drop(id: string): void;
}

/** Ödül satırı: ilan tahtası ve defter aynı yazıyı kullanır. */
export function rewardText(c: Contract): string {
  return `${fmt(c.gold)} altın · Nam +${c.nam}${c.relWith && c.rel > 0 ? ` · İlişki +${c.rel}` : ''}`;
}

/** Kaptan Defteri: hikâye, alınan görevler, hazine haritası ve yadigârlar. Açıkken oyun durur. */
export class Journal {
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private openedAt = 0;

  constructor(
    parent: HTMLElement,
    private readonly api: JournalApi,
  ) {
    this.root = el('div', 'overlay journal', undefined, parent);
    this.root.hidden = true;
    const panel = el('div', 'parchment journal-panel', undefined, this.root);
    const head = el('div', 'journal-head', undefined, panel);
    el('h2', undefined, 'Kaptan Defteri', head);
    button('Kapat', () => this.api.close(), 'btn small', head);
    this.body = el('div', 'journal-body', undefined, panel);
    // Boş yere dokununca kapanır (açan dokunuş hariç)
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root && performance.now() - this.openedAt > 400) this.api.close();
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  show(): void {
    this.root.hidden = false;
    this.openedAt = performance.now();
    this.render();
    this.body.scrollTop = 0;
  }

  hide(): void {
    this.root.hidden = true;
  }

  private trackButton(parent: HTMLElement, id: string): void {
    const on = this.api.player().quests.track === id;
    const b = button(on ? 'İzleniyor' : 'İzle', () => {
      this.api.track(id);
      this.render();
    }, `btn small${on ? ' picked' : ''}`, parent);
    b.disabled = on;
  }

  private render(): void {
    const p = this.api.player();
    const q = p.quests;
    const b = this.body;
    b.replaceChildren();
    const left = el('div', 'journal-col', undefined, b);
    const right = el('div', 'journal-col', undefined, b);

    // --- hikâye
    const ch = currentChapter(q);
    el('h3', 'sec-title', ch ? `Hikâye · Bölüm ${q.chapter + 1}/${STORY.length}` : 'Hikâye tamamlandı', left);
    if (ch) {
      const box = el('div', 'entry', undefined, left);
      const top = el('div', 'entry-top', undefined, box);
      el('b', undefined, ch.title, top);
      this.trackButton(top, 'story');
      el('div', 'entry-text', ch.text, box);
      el('div', 'entry-from', ch.speaker, box);
      el('div', 'entry-goal', goalText(p, ch.goal, q.count), box);
    }
    if (q.chapter > 0) {
      const done = el('div', 'chapters', undefined, left);
      for (const c of STORY.slice(0, q.chapter)) el('span', undefined, `✓ ${c.title}`, done);
    }

    // --- ilanlar
    el('h3', 'sec-title', `Görevler ${q.contracts.length}/${MAX_CONTRACTS}`, left);
    if (q.contracts.length === 0) el('div', 'dim', 'Elinde görev yok. Limanlarda Görevler sekmesindeki ilanlara bak.', left);
    for (const c of q.contracts) {
      const box = el('div', 'entry', undefined, left);
      const top = el('div', 'entry-top', undefined, box);
      el('b', undefined, contractTitle(c), top);
      const act = el('div', 'entry-act', undefined, top);
      this.trackButton(act, c.id);
      const drop = button('Bırak', () => {
        if (drop.dataset.sure) {
          this.api.drop(c.id);
          this.render();
        } else {
          drop.dataset.sure = '1';
          drop.textContent = 'Emin misin?';
        }
      }, 'btn small', act);
      el('div', 'entry-text', contractText(c, p), box);
      el('div', 'entry-goal', rewardText(c), box);
    }

    // --- filo
    const slots = fleetSlots(namLevel(p.nam));
    el('h3', 'sec-title', `Filo ${p.fleet.length}/${slots}`, left);
    if (p.fleet.length === 0) {
      el('div', 'dim', slots > 0
        ? 'Yağmaladığın geminin yanında kal ve bir kez daha eylem tuşuna bas: gemi filona katılır.'
        : `Nam seviyesi ${FLEET_MIN_LEVEL} olunca teslim aldığın bir gemiyi yanına katabilirsin.`, left);
    }
    for (const s of p.fleet) el('div', 'entry-text', `⚓ ${s.name} · ${SHIPS[s.cls].name} · can %${Math.round((s.hp / s.maxHp) * 100)} · ${s.crew} levent`, left);

    // --- hazine
    el('h3', 'sec-title', 'Hazine haritası', right);
    if (p.treasure) {
      const box = el('div', 'entry', undefined, right);
      const top = el('div', 'entry-top', undefined, box);
      el('b', undefined, '✖ Gömülü hazine', top);
      this.trackButton(top, 'treasure');
      el('div', 'entry-text', p.treasure.hint, box);
      el('div', 'entry-goal', device.touch ? 'Kırmızı çarpının önünde yelkeni kıs, Kaz düğmesine bas' : 'Kırmızı çarpının önünde yelkeni kıs, F ile kaz', box);
    }
    const pieces = el('div', 'pieces', undefined, right);
    for (let i = 0; i < MAP_PIECES; i++) el('i', i < p.mapPieces ? 'on' : '', undefined, pieces);
    el('span', undefined, `${p.mapPieces}/${MAP_PIECES} parça`, pieces);
    el('div', 'dim', 'Yağmaladığın gemilerden harita parçası çıkabilir. Üç parça yeni bir hazinenin yerini gösterir.', right);

    // --- yadigârlar
    el('h3', 'sec-title', `Yadigârlar ${p.relics.length}/${RELIC_IDS.length}`, right);
    const grid = el('div', 'relics', undefined, right);
    for (const id of RELIC_IDS) {
      const r = RELICS[id];
      const own = p.relics.includes(id);
      const row = el('div', `relic${own ? ' own' : ''}`, undefined, grid);
      el('span', 'relic-icon', own ? r.icon : '?', row);
      const t = el('div', undefined, undefined, row);
      el('b', undefined, own ? r.name : r.story ? 'Hikâyenin sonunda' : 'Bir hazinede saklı', t);
      if (own) el('div', undefined, r.effect, t);
    }
    el('div', 'dim journal-stats', `Yağmalanan ${fmt(p.stats.plundered)} · Batırılan ${fmt(p.stats.sunk)} · Biten görev ${fmt(q.done)} · Bulunan hazine ${fmt(p.treasuresFound)}`, right);
  }
}
