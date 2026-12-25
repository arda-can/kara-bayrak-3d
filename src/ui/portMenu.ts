import { GROUPS, GROUP_IDS, STATES, STATE_IDS, ownerName, type OwnerId } from '../data/factions';
import { flagDataUrl } from '../render/flags';
import { portOwner } from '../logic/relations';
import { GIFT_MAX, GIFT_REL, HOSTILE_AT, canJoin, giftBlock, giftCost, joinGroup, leaveGroup, memberDiscount, relationLabel, sendGift } from '../logic/relations';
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
import { GOLD_PACKS, store, type BuyResult } from '../platform/store';
import { ISLAND_BY_ID } from '../data/islands';
import type { IslandId } from '../data/types';
import { INVEST_REL, MAX_PER_PORT, WORKSHOPS, storageCap, type WorkshopKind } from '../data/workshops';
import { buildFail, buildWorkshop, collect, demandPorts, holdingsAt, investBlock, kindsAt, producing, sellStock, type Holding } from '../logic/workshops';
import { ISLANDS } from '../data/islands';
import type { NoteKind } from './hud';
import { BOARD_DAYS, MAX_CONTRACTS, acceptContract, canDeliver, contractText, contractTitle, currentChapter, deliver, goalText, offersFor, type Contract } from '../logic/quests';
import { rewardText } from './journal';
import { FLEET_MIN_LEVEL, fleetCombat, fleetRepairCost, fleetSlots, nextSlotLevel, repairFleetShip, saleValue, sellFleetShip } from '../logic/fleet';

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
  /** Altın paketi satın al (mağaza sağlayıcısı üzerinden). */
  buyGold(packId: string): Promise<BuyResult>;
  /** Görev defteri değişti (ilan alındı). */
  questsChanged(): void;
  /** Tedarik teslim edildi: ödülü öde. */
  questPaid(c: Contract): void;
}


type Tab = 'market' | 'quests' | 'shipyard' | 'ships' | 'tavern' | 'repair' | 'fleet' | 'invest' | 'gold';
const TAB_NAMES: Record<Tab, string> = { market: 'Pazar', quests: 'Görevler', shipyard: 'Tersane', ships: 'Gemiler', tavern: 'Meyhane', repair: 'Onarım', fleet: 'Filo', invest: 'Atölye', gold: 'Hazine' };
/** Sekme simgeleri (CSS ::before ile; metin değişmez). */
const TAB_ICONS: Record<Tab, string> = { market: '⚖', quests: '📌', shipyard: '⚒', ships: '⛵', tavern: '🍺', repair: '🔨', fleet: '⚓', invest: '🏭', gold: '💰' };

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
    // Teslim edilecek mal hazırsa doğrudan ilan tahtası açılır
    if (this.api.player().quests.contracts.some((c) => canDeliver(this.api.player(), c, island.id))) this.tab = 'quests';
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
    tabs.push('quests');
    if (s.shipyard) tabs.push('shipyard');
    if (s.shipSales && s.shipSales.length > 0) tabs.push('ships');
    // Her limanda adam bulunur; meyhanesi olmayan küçük limanlarda daha pahalı
    tabs.push('tavern');
    if (s.repair) tabs.push('repair');
    if (this.api.player().fleet.length > 0 || fleetSlots(namLevel(this.api.player().nam)) > 0) tabs.push('fleet');
    if (kindsAt(this.island!).length > 0 || holdingsAt(this.api.player(), this.island!.id).length > 0) tabs.push('invest');
    tabs.push('gold');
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
    this.tabs.classList.toggle('many', this.availableTabs().length > 8);
    for (const t of this.availableTabs()) {
      const b = button(TAB_NAMES[t], () => {
        this.tab = t;
        this.render();
      }, `tab${t === this.tab ? ' active' : ''}`);
      b.dataset.icon = TAB_ICONS[t];
      if (t === 'quests' && this.offers(isl, p).length > 0) b.classList.add('has-new');
      this.tabs.appendChild(b);
    }

    this.body.replaceChildren();
    if (this.tab === 'market') this.renderMarket(isl, p, stats.cargo);
    else if (this.tab === 'quests') this.renderQuests(isl, p);
    else if (this.tab === 'shipyard') this.renderShipyard(isl, p);
    else if (this.tab === 'ships') this.renderShips(isl, p);
    else if (this.tab === 'tavern') this.renderTavern(isl, p, stats.crew);
    else if (this.tab === 'invest') this.renderInvest(isl, p, stats.cargo, stats.crew);
    else if (this.tab === 'fleet') this.renderFleet(isl, p, stats.crew);
    else if (this.tab === 'gold') this.renderGold(p);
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

  private offers(isl: IslandDef, p: PlayerState): Contract[] {
    return offersFor(isl, this.api.day(), p, ISLANDS);
  }

  /** İlan tahtası: eldeki görevler (teslim edilebilenler) ve bu limanın ilanları. */
  private renderQuests(isl: IslandDef, p: PlayerState): void {
    const q = p.quests;
    const ch = currentChapter(q);
    if (ch) el('div', 'ship-line', `⚑ ${ch.title}: ${goalText(p, ch.goal, q.count)}`, this.body);

    if (q.contracts.length > 0) {
      el('h3', 'sec-title', `Üstündeki görevler (${q.contracts.length}/${MAX_CONTRACTS})`, this.body);
      const t = el('table', 'grid quests', undefined, this.body);
      for (const c of q.contracts) {
        const td = this.questRow(t, c, p);
        if (c.kind !== 'supply' || c.from !== isl.id) continue;
        const b = button('Teslim et', () => this.act(() => {
          if (deliver(p, c, isl.id)) this.api.questPaid(c);
        }), 'btn small primary', td);
        b.disabled = !canDeliver(p, c, isl.id);
      }
    }

    el('h3', 'sec-title', `${isl.name} ilan tahtası`, this.body);
    const offers = this.offers(isl, p);
    const full = q.contracts.length >= MAX_CONTRACTS;
    if (offers.length === 0) el('div', 'dim', 'Tahtada yeni ilan kalmadı.', this.body);
    const t = el('table', 'grid quests', undefined, this.body);
    for (const c of offers) {
      const td = this.questRow(t, c, p);
      const b = button('Görevi al', () => this.act(() => {
        if (acceptContract(p, c) !== null) return;
        this.api.notify(`Görev alındı: ${contractTitle(c)}`, 'good');
        this.api.questsChanged();
      }), 'btn small', td);
      b.disabled = full;
    }
    el('div', 'dim note-line', `${full ? `Aynı anda en çok ${MAX_CONTRACTS} görev alınır. ` : ''}İlanlar ${BOARD_DAYS} günde bir yenilenir. Görevlerin süresi yok; vazgeçersen Kaptan Defteri'nden bırakabilirsin.`, this.body);
  }

  /** Görev satırı; düğmelerin konacağı hücreyi döndürür. */
  private questRow(t: HTMLElement, c: Contract, p: PlayerState): HTMLElement {
    const tr = el('tr', undefined, undefined, t);
    const info = el('td', undefined, undefined, tr);
    el('b', undefined, contractTitle(c), info);
    el('div', 'dim', contractText(c, p), info);
    el('div', 'ws-demand', rewardText(c), info);
    return el('td', 'actions', undefined, tr);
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
    el('div', 'dim note-line', 'Kürekli: çevik, kalabalık tayfa, karşı rüzgârda kürekle yürür. Savaş: dengeli. Yük: en geniş ambar, en ağır. Akıncı: latin yelkenli, rüzgârda en hızlı ama az toplu. 5 kademe, aynı kademede kol değiştirebilirsin.', this.body);
  }

  /** Altın paketleri (Google Play satın alma). */
  private renderGold(p: PlayerState): void {
    const st = store();
    el('div', 'dim note-line', st.name === 'none'
      ? 'Altın paketleri Google Play sürümünde satın alınabilir. Web sürümünde yalnızca oynayarak altın kazanılır.'
      : st.name === 'demo'
        ? 'DENEME MAĞAZASI: gerçek para alınmaz.'
        : 'Ödeme Google Play üzerinden yapılır. Altın hemen hesabına eklenir.', this.body);
    const grid = el('div', 'gold-packs', undefined, this.body);
    for (const pack of GOLD_PACKS) {
      const card = el('div', 'gold-pack', undefined, grid);
      if (pack.tag) el('div', 'gold-tag', pack.tag, card);
      el('div', 'gold-amount', `${fmt(pack.gold)}`, card);
      el('div', 'dim', 'altın', card);
      const price = st.price(pack.id);
      const b = button(price ?? (st.name === 'none' ? 'Play sürümünde' : '…'), async () => {
        b.disabled = true;
        const r = await this.api.buyGold(pack.id);
        if (r.ok) this.api.notify(`${fmt(r.gold)} altın hazinene eklendi`, 'good');
        else if (r.reason === 'error') this.api.notify('Satın alma tamamlanamadı', 'bad');
        this.render();
      }, 'btn primary small', card);
      b.disabled = !st.ready();
    }
    el('div', 'dim note-line', `Şu an ${fmt(p.gold)} altının var. Satın alınan altın kaydına yazılır. Batarsan altının %${Math.round(CONFIG.death.goldLossFrac * 100)}'unu kaybedersin: büyük alımları limandayken harca.`, this.body);
  }

  /** Atölyeler: buradakiler (depo, yükle, sat), kurulabilecekler ve başka limanlardakilerin özeti. */
  private renderInvest(isl: IslandDef, p: PlayerState, cargoCap: number, maxCrew: number): void {
    const day = this.api.day();
    const block = investBlock(isl, p);
    const mine = holdingsAt(p, isl.id);
    const working = producing(isl, p);
    el('div', 'dim note-line', 'Atölye her gün (3 dakika) mal üretir ve buradaki depoda biriktirir. Uğrayınca ambarına yükle, o malı arayan bir limanda iyi fiyata sat ya da burada ucuza sat. Depo dolunca üretim durur.', this.body);

    if (mine.length > 0) {
      el('h3', 'sec-title', 'Buradaki atölyelerin', this.body);
      if (!working) el('div', 'warn-line', 'Liman sana kapalı: atölyelerin üretmiyor.', this.body);
      const t = el('table', 'grid invest', undefined, this.body);
      for (const h of mine) this.holdingRow(t, isl, p, h, day, cargoCap, maxCrew);
    }

    const kinds = kindsAt(isl).filter((k) => !mine.some((h) => h.kind === k));
    if (kinds.length > 0) {
      el('h3', 'sec-title', `Kurulabilecek atölyeler (${mine.length}/${MAX_PER_PORT})`, this.body);
      if (block === 'relation') {
        const o = portOwner(isl);
        el('div', 'warn-line', `Atölye kurmak için ${o ? ownerName(o) : 'liman sahibi'} ile ilişkin en az "İyi" (+${INVEST_REL}) olmalı (şu an ${Math.round(o ? p.rel[o] : 0)}). Hediye gönder ya da düşmanlarını vur.`, this.body);
        if (o) this.giftButton(el('div', 'hud-row', undefined, this.body), p, o);
      } else if (block === 'closed') el('div', 'warn-line', 'Bu liman sana kapalı.', this.body);
      const t = el('table', 'grid invest', undefined, this.body);
      for (const k of kinds) {
        const def = WORKSHOPS[k];
        const tr = el('tr', undefined, undefined, t);
        el('td', 'ws-name', `${def.icon} ${def.name}`, tr);
        const out = def.good ? `Günde ${def.perDay} ${GOODS[def.good].name}` : `Günde ${def.perDay} denizci yetiştirir`;
        const sell = def.good ? ` · burada ${sellPrice(isl, def.good, day, this.api.market()) ?? '-'} altın/birim` : ' · ücretsiz tayfa';
        const info = el('td', 'dim', out + sell, tr);
        if (def.good) el('div', 'ws-demand', this.demandText(def.good), info);
        const td = el('td', 'actions', undefined, tr);
        const fail = buildFail(p, isl, k);
        const b = button(`Kur · ${fmt(def.cost)}`, () => {
          const r = buildWorkshop(p, isl, k, day);
          if (r === null) {
            this.api.notify(`${def.name} kuruldu: -${fmt(def.cost)} altın. Her gün üretecek.`, 'good');
            this.api.spent('upgrade', def.cost);
            this.api.changed();
          }
          this.render();
        }, 'btn small', td);
        b.disabled = fail !== null;
        if (fail === 'full') b.textContent = 'Liman dolu';
        else if (fail === 'gold') b.title = 'Altın yetmiyor';
      }
    }

    // Başka limanlardaki atölyeler: nerede ne birikti
    const others = (Object.entries(p.holdings) as [IslandId, Holding[]][]).filter(([id]) => id !== isl.id);
    if (others.length > 0) {
      el('h3', 'sec-title', 'Diğer atölyelerin', this.body);
      const ul = el('div', 'ws-others', undefined, this.body);
      for (const [id, list] of others) {
        const where = ISLAND_BY_ID[id];
        const txt = list
          .map((h) => {
            const d = WORKSHOPS[h.kind];
            const unit = d.good ? GOODS[d.good].name : 'denizci';
            return `${d.icon} ${Math.floor(h.stock)}/${storageCap(d)} ${unit}`;
          })
          .join(' · ');
        el('div', '', `${where?.name ?? id}: ${txt}`, ul);
      }
    }
  }

  private demandText(g: import('../data/types').GoodId): string {
    const ps = demandPorts(g, ISLANDS, 3);
    return ps.length ? `İyi satılır: ${ps.map((p) => `${p.name} (${p.prices?.[g]})`).join(', ')}` : '';
  }

  private holdingRow(t: HTMLElement, isl: IslandDef, p: PlayerState, h: Holding, day: number, cargoCap: number, maxCrew: number): void {
    const def = WORKSHOPS[h.kind];
    const tr = el('tr', undefined, undefined, t);
    el('td', 'ws-name', `${def.icon} ${def.name}`, tr);
    const n = Math.floor(h.stock);
    const cap = storageCap(def);
    const unit = def.good ? GOODS[def.good].name : 'denizci';
    const info = el('td', n >= cap ? 'ws-full' : 'dim', `Depo: ${n}/${cap} ${unit}${n >= cap ? ' (dolu, üretim durdu)' : ''}`, tr);
    if (def.good) el('div', 'ws-demand', this.demandText(def.good), info);
    const td = el('td', 'actions', undefined, tr);
    if (def.good) {
      const room = cargoCap - cargoUsed(p.cargo);
      const take = button(`Ambara yükle (${Math.min(n, Math.max(0, room))})`, () => {
        const got = collect(p, isl.id, h.kind as WorkshopKind, { cargo: cargoCap, crew: maxCrew });
        if (got > 0) this.api.notify(`${got} ${unit} ambara yüklendi`, 'good');
        this.api.changed();
        this.render();
      }, 'btn small', td);
      take.disabled = n <= 0 || room <= 0;
      const price = sellPrice(isl, def.good, day, this.api.market());
      if (price !== null) {
        const sb = button(`Burada sat · ${fmt(n * price)}`, () => {
          const r = sellStock(p, isl.id, h.kind as WorkshopKind, price);
          if (r.qty > 0) {
            this.api.notify(`${r.qty} ${unit} satıldı: +${fmt(r.total)} altın`, 'good');
            this.api.sold(r.total, r.qty);
          }
          this.api.changed();
          this.render();
        }, 'btn small', td);
        sb.disabled = n <= 0;
      }
    } else {
      const room = maxCrew - p.crew;
      const b = button(`Gemiye al (${Math.min(n, Math.max(0, room))})`, () => {
        const got = collect(p, isl.id, h.kind as WorkshopKind, { cargo: cargoCap, crew: maxCrew });
        if (got > 0) this.api.notify(`${got} yetişmiş denizci gemiye katıldı`, 'good');
        this.api.changed();
        this.render();
      }, 'btn small', td);
      b.disabled = n <= 0 || room <= 0;
    }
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
      const td = el('td', 'actions', undefined, tr);
      if (p.group !== id && v < GIFT_MAX) this.giftButton(td, p, id, 'btn tiny');
    };
    el('div', 'dim note-line', `Hediye: elçinle armağan gönderirsin, ilişki +${GIFT_REL} artar (en fazla +${GIFT_MAX}). Araları ne kadar kötüyse o kadar pahalı.`, box);
    for (const s of STATE_IDS) row(s, STATES[s].name, p.rel[s]);
    for (const g of GROUP_IDS) if (g !== 'karaBayrak' || p.group === g || isl.id === GROUPS[g].home) row(g, GROUPS[g].name + (GROUPS[g].aggressive ? ' ⚔' : ''), p.rel[g], p.group === g);
  }

  /** Bir tarafa hediye gönderme düğmesi (Meyhane ilişki tablosu ve Atölye uyarısı). */
  private giftButton(parent: HTMLElement, p: PlayerState, id: OwnerId, cls = 'btn small'): void {
    const cost = giftCost(p.rel[id]);
    const b = button(`🎁 Hediye · ${fmt(cost)}`, () => this.act(() => {
      const r = sendGift(p, id);
      if (!r.ok) return;
      this.api.spent('repair', r.cost);
      this.api.notify(`${ownerName(id)} hediyeni kabul etti: ilişki ${relationLabel(p.rel[id])} (${p.rel[id] > 0 ? '+' : ''}${Math.round(p.rel[id])})`, 'good');
    }), cls, parent);
    b.disabled = giftBlock(p, id) !== null;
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

  /** Filo: yanındaki gemiler, onarımı ve satışı. */
  private renderFleet(isl: IslandDef, p: PlayerState, maxCrew: number): void {
    const lv = namLevel(p.nam);
    const slots = fleetSlots(lv);
    const next = nextSlotLevel(lv);
    el('div', 'ship-line', `Filon: ${p.fleet.length}/${slots} gemi${next ? `  ·  sonraki yer Nam ${next}` : ''}`, this.body);
    if (p.fleet.length === 0) {
      el('div', 'dim', 'Filonda gemi yok. Teslim aldığın gemiyi yağmaladıktan sonra yanından ayrılma: bir kez daha F ile (dokunmatikte Filoya kat) leventlerini karşıya geçirip gemiyi filona katarsın.', this.body);
    } else {
      const t = el('table', 'grid fleet', undefined, this.body);
      for (const s of p.fleet) {
        const tr = el('tr', undefined, undefined, t);
        const info = el('td', undefined, undefined, tr);
        el('b', undefined, `${s.name} · ${SHIPS[s.cls].name}`, info);
        el('div', 'dim', `${fleetCombat(s.cls).cannons} top/borda · ${s.crew} levent`, info);
        const bar = el('div', 'fleet-hp', undefined, info);
        const f = s.hp / s.maxHp;
        el('i', f > 0.5 ? 'ok' : f > 0.25 ? 'warn' : 'bad', undefined, bar).style.width = `${Math.round(f * 100)}%`;
        el('span', undefined, `Can ${s.hp}/${s.maxHp}`, bar);
        const td = el('td', 'actions', undefined, tr);
        if (isl.services.repair && s.hp < s.maxHp) {
          const cost = fleetRepairCost(s, isl.repairCostPerHp);
          const rb = button(`Onar · ${fmt(Math.min(cost, p.gold))}`, () => this.act(() => {
            const r = repairFleetShip(p, s.id, isl.repairCostPerHp);
            if (r.repaired <= 0) return;
            this.api.spent('repair', r.cost);
            this.api.notify(`${s.name} onarıldı: +${r.repaired} can, -${fmt(r.cost)} altın`, 'good');
          }), 'btn small', td);
          rb.disabled = p.gold < 2;
        }
        const sell = button(`Sat · ${fmt(saleValue(s))}`, () => {
          if (!sell.dataset.sure) {
            sell.dataset.sure = '1';
            sell.textContent = 'Emin misin?';
            return;
          }
          this.act(() => {
            const r = sellFleetShip(p, s.id, maxCrew);
            if (!r) return;
            this.api.sold(r.gold, 0);
            this.api.notify(`${s.name} satıldı: +${fmt(r.gold)} altın${r.back > 0 ? `, ${r.back} levent geri döndü` : ''}`, 'good');
          });
        }, 'btn small', td);
      }
    }
    el('div', 'dim note-line', `Filo gemileri yanında yüzer; yalnızca sana saldıran ya da senin vurduğun gemilere ateş eder. Canı dörtte birin altına inen gemi dövüşü bırakır; batarsa leventleriyle birlikte kaybolur. Günlük ücretleri tayfanınkiyle birlikte ödenir. Haklar: Nam ${FLEET_MIN_LEVEL}'te 1, Nam 7'de 2, Nam 12'de 3 gemi.`, this.body);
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
