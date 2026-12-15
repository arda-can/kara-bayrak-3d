import { GROUPS, GROUP_IDS, STATES, STATE_IDS, ownerName, type OwnerId } from '../data/factions';
import { flagDataUrl } from '../render/flags';
import { portOwner } from '../logic/relations';
import { HOSTILE_AT, canJoin, joinGroup, leaveGroup, memberDiscount, relationLabel } from '../logic/relations';
import { CONFIG } from '../data/config';
import { GOODS, GOOD_IDS } from '../data/goods';
import type { IslandDef } from '../data/islands';
import { SHIPS, BRANCH_NAMES } from '../data/ships';
import type { ShipId } from '../data/types';
import { buyShip, shipOffers, tradeInValue } from '../logic/shipyard';
import { UPGRADES, UPGRADE_IDS } from '../data/upgrades';
import { buyGoods, buyPrice, cargoUsed, sellGoods, sellPrice, type MarketState } from '../logic/economy';
import type { PlayerState } from '../logic/player';
import { MERCHANT_FEAR_LEVEL, RECRUIT_PRICE, merchantsFear, namLevel, namProgress, namTitle, recruit } from '../logic/crew';
import { buyUpgrade, checkUpgrade, computeStats, missingHp, repair, repairCost } from '../logic/upgrades';
import { button, el, fmt } from './dom';
import type { NoteKind } from './hud';

export interface PortApi {
  player(): PlayerState;
  market(): MarketState;
  day(): number;
  /** Oyuncu durumu değişti (istatistikleri ve HUD'ı tazele). */
  changed(): void;
  closed(): void;
  /** Bu kasabaya akın başlat (menü kapanır). */
  raid(isl: IslandDef): void;
  canRaid(isl: IslandDef): boolean;
  notify(text: string, kind?: NoteKind): void;
  /** Oyuncunun gemisi değişti: modeli ve değerleri yeniden kur. */
  shipChanged(): void;
  /** Oynanış kaydı için gerçekleşen altın hareketleri (oyun durumunu etkilemez). */
  sold(gold: number, units: number): void;
  spent(kind: 'trade' | 'repair' | 'upgrade' | 'ship', gold: number): void;
}


type Tab = 'market' | 'shipyard' | 'ships' | 'tavern' | 'repair';
const TAB_NAMES: Record<Tab, string> = { market: 'Pazar', shipyard: 'Tersane', ships: 'Gemiler', tavern: 'Meyhane', repair: 'Onarım' };
/** Sekme simgeleri (CSS ::before ile; metin değişmez). */
const TAB_ICONS: Record<Tab, string> = { market: '⚖', shipyard: '⚒', ships: '⛵', tavern: '🍺', repair: '🔨' };

/** Liman menüsü: Pazar, Tersane, Meyhane (adaya göre) ve Onarım sekmeleri. */
export class PortMenu {
  private readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly flag: HTMLImageElement;
  private readonly owner: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly status: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly body: HTMLElement;
  private island: IslandDef | null = null;
  private tab: Tab = 'market';

  constructor(
    parent: HTMLElement,
    private readonly api: PortApi,
  ) {
    this.root = el('div', 'overlay port', undefined, parent);
    this.root.hidden = true;
    const panel = el('div', 'parchment port-panel', undefined, this.root);
    const head = el('div', 'port-head', undefined, panel);
    const titles = el('div', 'port-titles', undefined, head);
    this.flag = el('img', 'port-flag', undefined, titles) as HTMLImageElement;
    const tcol = el('div', undefined, undefined, titles);
    this.title = el('h2', undefined, '', tcol);
    this.owner = el('div', 'port-owner', '', tcol);
    this.sub = el('div', 'dim port-desc', '', tcol);
    this.status = el('div', 'port-status', '', head);
    this.tabs = el('div', 'tabs', undefined, panel);
    this.body = el('div', 'port-body', undefined, panel);
    const foot = el('div', 'port-foot', undefined, panel);
    el('span', 'dim hide-touch', 'ESC: denize açıl', foot);
    button('Denize Açıl', () => this.close(), 'btn primary', foot);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(island: IslandDef): void {
    this.island = island;
    document.body.classList.add('in-port');
    const avail = this.availableTabs();
    this.tab = avail[0];
    this.root.hidden = false;
    this.render();
  }

  close(): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
    this.island = null;
    document.body.classList.remove('in-port');
    this.api.closed();
  }

  private availableTabs(): Tab[] {
    const s = this.island!.services;
    const tabs: Tab[] = [];
    if (s.market) tabs.push('market');
    if (s.shipyard) tabs.push('shipyard');
    if (s.shipSales && s.shipSales.length > 0) tabs.push('ships');
    // Her limanda adam bulunur; meyhanesi olmayan küçük limanlarda daha pahalı
    tabs.push('tavern');
    if (s.repair) tabs.push('repair');
    return tabs;
  }

  private render(): void {
    const isl = this.island;
    if (!isl) return;
    const p = this.api.player();
    const stats = computeStats(p.shipId, p.upgrades);
    this.title.textContent = isl.name;
    this.sub.textContent = isl.description;
    const own = portOwner(isl);
    this.owner.textContent = own ? ownerName(own) : 'Bağımsız liman';
    this.flag.src = flagDataUrl(own ?? (isl.owner === 'corsair' ? 'karaBayrak' : 'none'));
    this.status.textContent = `${fmt(p.gold)} altın  ·  Can ${Math.ceil(p.hp)}/${stats.maxHp}  ·  Ambar ${cargoUsed(p.cargo)}/${stats.cargo}  ·  Tayfa ${p.crew}/${stats.crew}`;

    this.tabs.replaceChildren();
    for (const t of this.availableTabs()) {
      const b = button(TAB_NAMES[t], () => {
        this.tab = t;
        this.render();
      }, `tab${t === this.tab ? ' active' : ''}`);
      b.dataset.icon = TAB_ICONS[t];
      this.tabs.appendChild(b);
    }

    this.body.replaceChildren();
    if (this.tab === 'market') this.renderMarket(isl, p, stats.cargo);
    else if (this.tab === 'shipyard') this.renderShipyard(isl, p);
    else if (this.tab === 'ships') this.renderShips(isl, p);
    else if (this.tab === 'tavern') this.renderTavern(isl, p, stats.crew);
    else this.renderRepair(isl, p);
  }

  private act(fn: () => void): void {
    fn();
    this.api.changed();
    this.render();
  }

  private renderMarket(isl: IslandDef, p: PlayerState, capacity: number): void {
    const m = this.api.market();
    const day = this.api.day();
    // Ambar durumu + doğrudan büyütme (tersaneli limanlarda)
    const holdRow = el('div', 'hold-row', undefined, this.body);
    const used = cargoUsed(p.cargo);
    const holdBar = el('div', 'hold-bar', undefined, holdRow);
    el('div', 'hold-fill', undefined, holdBar).style.width = `${Math.min(100, (used / Math.max(1, capacity)) * 100).toFixed(0)}%`;
    el('span', 'hold-text', `Ambar ${used} / ${capacity}`, holdBar);
    if (isl.services.shipyard) {
      const ck = checkUpgrade(p, 'cargo', isl);
      if (ck.ok || ck.reason === 'gold') {
        const next = Math.floor(SHIPS[p.shipId].cargo * (1 + UPGRADES.cargo.perLevel * (p.upgrades.cargo + 1)));
        const b = button(`Ambarı büyüt → ${next} · ${fmt(ck.cost)} altın`, () => this.act(() => {
          const r = buyUpgrade(p, 'cargo', isl);
          if (r.ok) {
            this.api.spent('upgrade', r.cost);
            this.api.notify(`Ambar büyüdü: ${next} yer`, 'good');
          }
        }), 'btn small', holdRow);
        b.disabled = !ck.ok;
      }
    }
    const table = el('table', 'grid', undefined, this.body);
    const hr = el('tr', undefined, undefined, el('thead', undefined, undefined, table));
    for (const h of ['Mal', 'Ambarda', 'Alış', 'Satış', '', '']) el('th', undefined, h, hr);
    const tb = el('tbody', undefined, undefined, table);
    const free = capacity - cargoUsed(p.cargo);

    // Limanın alıp sattığı mallar; ambarda olup burada alınmayanlar en altta soluk gösterilir
    const traded = GOOD_IDS.filter((g) => isl.prices![g] !== undefined);
    const foreign = GOOD_IDS.filter((g) => isl.prices![g] === undefined && p.cargo[g] > 0);
    for (const g of traded) {
      const bp = buyPrice(isl, g, day, m)!;
      const sp = sellPrice(isl, g, day, m)!;
      const base = isl.prices![g]!;
      const tr = el('tr', undefined, undefined, tb);
      const name = el('td', 'good', undefined, tr);
      const dot = el('i', 'good-dot', undefined, name);
      dot.style.background = GOODS[g].color;
      el('span', undefined, GOODS[g].name, name);
      el('td', 'num', String(p.cargo[g]), tr);
      // Taban fiyata göre ucuz/pahalı ipucu
      const trend = bp < base * 0.9 ? ' ▼' : bp > base * 1.1 ? ' ▲' : '';
      el('td', `num${trend === ' ▼' ? ' cheap' : trend === ' ▲' ? ' dear' : ''}`, `${bp}${trend}`, tr);
      el('td', 'num', String(sp), tr);

      const buyTd = el('td', 'actions', undefined, tr);
      for (const n of [1, 5]) {
        const b = button(`Al ${n}`, () => this.act(() => {
          const r = buyGoods(p, m, isl, g, n, day, capacity);
          if (!r.ok) this.api.notify(r.reason === 'cargoFull' ? 'Ambar dolu!' : 'Altın yetmiyor!', 'bad');
          else this.api.spent('trade', r.total);
        }), 'btn small', buyTd);
        b.disabled = free <= 0 || p.gold < bp;
      }
      const sellTd = el('td', 'actions', undefined, tr);
      const s1 = button('Sat 1', () => this.act(() => {
        const r = sellGoods(p, m, isl, g, 1, day);
        if (r.ok) this.api.sold(r.total, r.qty);
      }), 'btn small', sellTd);
      const sAll = button('Hepsini Sat', () => this.act(() => {
        const r = sellGoods(p, m, isl, g, p.cargo[g], day);
        if (r.ok) this.api.sold(r.total, r.qty);
        if (r.ok) this.api.notify(`${r.qty} ${GOODS[g].name} satıldı: +${fmt(r.total)} altın`, 'good');
      }), 'btn small', sellTd);
      s1.disabled = sAll.disabled = p.cargo[g] <= 0;
    }
    for (const g of foreign) {
      const tr = el('tr', 'dim', undefined, tb);
      const name = el('td', 'good', undefined, tr);
      const dot = el('i', 'good-dot', undefined, name);
      dot.style.background = GOODS[g].color;
      el('span', undefined, GOODS[g].name, name);
      el('td', 'num', String(p.cargo[g]), tr);
      el('td', 'dim', 'Bu limanda alıcısı yok', tr).colSpan = 4;
    }
    el('div', 'dim note-line', 'Fiyatlar her gün ±%20 dalgalanır. Bir malı çok satarsan burada fiyatı geçici olarak düşer.', this.body);
  }

  private renderShipyard(isl: IslandDef, p: PlayerState): void {
    el('div', 'ship-line', `Gemin: ${SHIPS[p.shipId].name}`, this.body);
    const table = el('table', 'grid', undefined, this.body);
    const tb = el('tbody', undefined, undefined, table);
    for (const id of UPGRADE_IDS) {
      const def = UPGRADES[id];
      const level = p.upgrades[id];
      const check = checkUpgrade(p, id, isl);
      const tr = el('tr', undefined, undefined, tb);
      el('td', 'good', def.name, tr);
      const pips = el('td', 'pips', undefined, tr);
      for (let i = 0; i < CONFIG.upgrades.maxLevel; i++) {
        el('i', `pip${i < level ? ' on' : ''}${i >= isl.maxUpgradeLevel ? ' locked' : ''}`, undefined, pips);
      }
      el('td', 'dim', `${def.effectLabel} / seviye`, tr);
      const td = el('td', 'actions', undefined, tr);
      if (check.ok || check.reason === 'gold') {
        const b = button(`Geliştir · ${fmt(check.cost)} altın`, () => this.act(() => {
          const r = buyUpgrade(p, id, isl);
          if (r.ok) {
            this.api.spent('upgrade', r.cost);
            this.api.notify(`${def.name} seviye ${p.upgrades[id]} oldu`, 'good');
          }
        }), 'btn small wide', td);
        b.disabled = !check.ok;
      } else if (check.reason === 'max') {
        el('span', 'dim', 'En üst seviye', td);
      } else {
        el('span', 'dim', "Seviye 4-5 yalnızca İstanbul'da (Tersane-i Amire)", td);
      }
    }
  }

  private renderShips(isl: IslandDef, p: PlayerState): void {
    const cur = SHIPS[p.shipId];
    el('div', 'ship-line', `Gemin: ${cur.name}  ·  eski gemin için ${fmt(tradeInValue(p.shipId))} altın iade alırsın. Geliştirmeler yeni gemiye taşınmaz.`, this.body);
    const offers = shipOffers(p, isl);
    if (offers.length === 0) el('div', 'dim', 'Bu limanda satılık gemi yok.', this.body);
    const table = el('table', 'grid', undefined, this.body);
    const hr = el('tr', undefined, undefined, el('thead', undefined, undefined, table));
    for (const h of ['Gemi', 'Can', 'Top/borda', 'Hız', 'Ambar', 'Mürettebat', '']) el('th', undefined, h, hr);
    const tb = el('tbody', undefined, undefined, table);
    const row = (label: string, s: (typeof SHIPS)[ShipId], action: (td: HTMLElement) => void) => {
      const tr = el('tr', undefined, undefined, tb);
      el('td', 'good', label, tr);
      for (const v of [fmt(s.hp), String(s.cannonsPerSide), String(s.maxSpeed), String(s.cargo), String(s.crew)]) el('td', 'num', v, tr);
      action(el('td', 'actions', undefined, tr));
    };
    // Mevcut gemi geliştirmeleriyle gösterilir; karşılaştırma gerçek değerlere göre olsun
    const eff = computeStats(p.shipId, p.upgrades);
    row(`${cur.name} (şu an)`, { ...cur, hp: eff.maxHp, maxSpeed: Math.round(eff.maxSpeed * 10) / 10, cargo: eff.cargo }, (td) => el('span', 'dim', 'Mevcut', td));
    for (const o of offers) {
      row(`${SHIPS[o.id].name} · ${BRANCH_NAMES[SHIPS[o.id].branch]} ${SHIPS[o.id].tier}`, SHIPS[o.id], (td) => {
        if (o.reason === 'notLarger') {
          el('span', 'dim', 'Daha küçük', td);
          return;
        }
        if (o.reason === 'cargo') {
          el('span', 'dim', `Ambar sığmıyor (en fazla ${SHIPS[o.id].cargo}): fazla yükü sat`, td);
          return;
        }
        const b = button(`Satın al · ${fmt(o.net)} altın`, () => this.act(() => {
          const r = buyShip(p, o.id, isl);
          if (r.ok) {
            this.api.spent('ship', r.net);
            this.api.shipChanged();
            this.api.notify(`${SHIPS[o.id].name} aldın!`, 'good');
          }
        }), 'btn small wide', td);
        b.disabled = !o.ok;
      });
    }
    el('div', 'dim note-line', 'Kürekli gemiler hızlı ve çevik, kalabalık tayfayla borda ve akın için iyi; savaş gemileri dengeli; yük gemileri geniş ambarlı ama hantal. 5 kademe, aynı kademede kol değiştirebilirsin.', this.body);
  }

  private renderTavern(isl: IslandDef, p: PlayerState, maxCrew: number): void {
    const price = Math.round((isl.services.tavern ? RECRUIT_PRICE : RECRUIT_PRICE * 1.5) * memberDiscount(isl, p.group));
    const box = el('div', 'repair', undefined, this.body);
    el('div', '', `Tayfa: ${p.crew} / ${maxCrew}`, box);
    el('div', 'dim', `Adam başı ${price} altın${isl.services.tavern ? '' : ' (meyhane yok, köyden adam: pahalı)'}. Az tayfayla toplar yavaş dolar, çok azla gemi de yavaşlar.`, box);
    const room = maxCrew - p.crew;
    const row = el('div', 'hud-row', undefined, box);
    for (const n of [5, 20]) {
      const b = button(`+${n} adam · ${fmt(n * price)}`, () => this.hire(p, n, maxCrew, price), 'btn small', row);
      b.disabled = room <= 0 || p.gold < price;
    }
    const full = Math.min(room, Math.floor(p.gold / price));
    const b = button(room <= 0 ? 'Kadro tam' : `Kadroyu doldur (${full}) · ${fmt(full * price)}`, () => this.hire(p, room, maxCrew, price), 'btn wide', box);
    b.disabled = full <= 0;
    const lv = namLevel(p.nam);
    el('div', 'dim note-line', `Nam: seviye ${lv} · ${namTitle(lv)} (${Math.round(namProgress(p.nam) * 100)}%). ${merchantsFear(lv) ? 'Tüccarlar bayrağından korkuyor.' : `Seviye ${MERCHANT_FEAR_LEVEL}'e kadar tüccarlar senden korkmaz.`}`, this.body);
    this.renderFactions(isl, p);
    if (!isl.safeHarbor && this.api.canRaid(isl)) {
      const rb = el('div', 'raid-box', undefined, this.body);
      const o = portOwner(isl);
      el('div', 'dim', `Kasabaya akın: tayfanın 2/3'ü karaya çıkar.${o ? ` ${ownerName(o)} ile aran çok bozulur, kale ateş açar.` : ''}`, rb);
      button('Askerlerini gönder (akın)', () => this.api.raid(isl), 'btn small danger', rb);
    }
  }

  /** Bu limanın korsan grubu (katılma/ayrılma) ve tüm taraflarla ilişkiler. */
  private renderFactions(isl: IslandDef, p: PlayerState): void {
    const box = el('div', 'factions', undefined, this.body);
    const here = GROUP_IDS.find((g) => GROUPS[g].home === isl.id);
    if (here) {
      const gd = GROUPS[here];
      el('div', '', `${gd.name}`, box);
      el('div', 'dim', gd.desc, box);
      if (p.group === here) {
        el('div', 'good', 'Bu grubun üyesisin: yuvalarında adam %25 ucuz, yağmanın %10\'u gruba.', box);
        button('Gruptan ayrıl', () => this.act(() => {
          leaveGroup(p.rel, here);
          p.group = null;
          this.api.notify(`${gd.name} grubundan ayrıldın`, 'bad');
        }), 'btn small', box);
      } else {
        const block = canJoin(here, p.nam, p.rel, p.group);
        const why: Record<string, string> = {
          notJoinable: 'Bu grup yabancı reis almaz.',
          nam: `Katılmak için Nam seviyesi ${gd.joinNam} gerekli.`,
          relation: 'Sana henüz güvenmiyorlar (ilişkini düzelt).',
        };
        if (block && block !== 'already') el('div', 'dim', why[block], box);
        const b = button(`${gd.name} grubuna katıl`, () => this.act(() => {
          joinGroup(p.rel, here, p.group);
          p.group = here;
          this.api.notify(`${gd.name} seni aralarına aldı!`, 'good');
        }), 'btn wide', box);
        b.disabled = block !== null;
      }
    }
    const t = el('table', 'rel-table', undefined, box);
    const row = (id: OwnerId, name: string, v: number, mine = false) => {
      const tr = el('tr', mine ? 'mine' : '', undefined, t);
      const nameTd = el('td', '', undefined, tr);
      const img = el('img', 'rel-flag', undefined, nameTd) as HTMLImageElement;
      img.src = flagDataUrl(id);
      el('span', undefined, name, nameTd);
      el('td', v >= 15 ? 'good' : v <= HOSTILE_AT ? 'bad' : 'dim', `${relationLabel(v)} (${v > 0 ? '+' : ''}${Math.round(v)})`, tr);
    };
    for (const s of STATE_IDS) row(s, STATES[s].name, p.rel[s]);
    for (const g of GROUP_IDS) if (g !== 'karaBayrak' || p.group === g || isl.id === GROUPS[g].home) row(g, GROUPS[g].name + (GROUPS[g].aggressive ? ' ⚔' : ''), p.rel[g], p.group === g);
  }

  private hire(p: PlayerState, n: number, maxCrew: number, price: number): void {
    this.act(() => {
      const r = recruit(p, n, maxCrew, price);
      if (r.hired > 0) {
        this.api.spent('repair', r.cost);
        this.api.notify(`${r.hired} adam gemiye katıldı: -${fmt(r.cost)} altın`, 'good');
      }
    });
  }

  private renderRepair(isl: IslandDef, p: PlayerState): void {
    const missing = missingHp(p);
    const cost = repairCost(p, isl);
    const box = el('div', 'repair', undefined, this.body);
    el('div', undefined, `Eksik can: ${missing}`, box);
    el('div', 'dim', `Ücret: eksik can başına ${isl.repairCostPerHp} altın${isl.repairCostPerHp < 2 ? ' (ucuz onarım!)' : ''}`, box);
    if (missing <= 0) {
      el('div', 'ok', 'Gemin sapasağlam.', box);
      return;
    }
    const affordable = Math.min(missing, Math.floor(p.gold / isl.repairCostPerHp));
    const label = affordable >= missing ? `Tamamını Onar · ${fmt(cost)} altın` : `Yettiği Kadar Onar (${affordable} can) · ${fmt(affordable * isl.repairCostPerHp)} altın`;
    const b = button(label, () => this.act(() => {
      const r = repair(p, isl);
      if (r.repaired > 0) this.api.spent('repair', r.cost);
      if (r.repaired > 0) this.api.notify(`${r.repaired} can onarıldı: -${fmt(r.cost)} altın`, 'good');
    }), 'btn primary', box);
    b.disabled = affordable <= 0;
  }
}
