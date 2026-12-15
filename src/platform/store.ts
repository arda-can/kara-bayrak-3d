/**
 * Altın paketleri (uygulama içi satın alma). Oyun yalnızca `store()` arayüzünü bilir:
 *
 *  - play : Google Play sürümü (TWA). Digital Goods API + Payment Request ile Play Billing.
 *           Ürün kimlikleri Play Console'da "uygulama içi ürün" olarak aynen açılmalı (fiyatı orada belirlenir).
 *           Satın alma tüketilir (consume) ki tekrar alınabilsin; açılışta tüketilmemiş alımlar
 *           (ör. ödeme sırasında uygulama kapandıysa) tamamlanır.
 *  - demo : `?magaza=demo` ile sahte satın alma (akışı denemek için, para alınmaz). `?magaza=kapali` kapatır.
 *  - none : web sürümü: paketler görünür ama "yalnızca Google Play sürümünde" yazar.
 */

export interface GoldPack {
  id: string;
  gold: number;
  /** Play Console için önerilen fiyat (TL); gerçek fiyat Play'den okunur. */
  suggestTry: number;
  tag?: string;
}

export const GOLD_PACKS: readonly GoldPack[] = [
  { id: 'altin_5000', gold: 5000, suggestTry: 29.99 },
  { id: 'altin_10000', gold: 10000, suggestTry: 49.99, tag: 'En çok alınan' },
  { id: 'altin_25000', gold: 25000, suggestTry: 99.99, tag: '+%25' },
  { id: 'altin_60000', gold: 60000, suggestTry: 199.99, tag: '+%50' },
];

export type BuyResult = { ok: true; gold: number } | { ok: false; reason: 'cancelled' | 'unavailable' | 'error'; message?: string };

export interface Store {
  readonly name: 'none' | 'demo' | 'play';
  /** Satın alma yapılabilir mi (Play hizmeti hazır / demo). */
  ready(): boolean;
  /** Paketin gösterilecek fiyatı ("29,99 TL"); bilinmiyorsa null. */
  price(id: string): string | null;
  /** Satın alır; başarılıysa altın kurulumda verilen `grant` ile oyuncuya verilir. */
  buy(id: string): Promise<BuyResult>;
}

const PREF_KEY = 'kb-magaza';
const GRANTED_KEY = 'kb-magaza-verilen';
const fmtTry = (v: number) => `${v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`;
const packOf = (id: string) => GOLD_PACKS.find((p) => p.id === id);

class NoStore implements Store {
  readonly name = 'none';
  ready(): boolean {
    return false;
  }
  price(): string | null {
    return null;
  }
  buy(): Promise<BuyResult> {
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }
}

class DemoStore implements Store {
  readonly name = 'demo';
  constructor(private readonly grant: (gold: number) => void) {}
  ready(): boolean {
    return true;
  }
  price(id: string): string | null {
    const p = packOf(id);
    return p ? fmtTry(p.suggestTry) : null;
  }
  buy(id: string): Promise<BuyResult> {
    const p = packOf(id);
    if (!p) return Promise.resolve({ ok: false, reason: 'error' });
    const yes = window.confirm(`DENEME MAĞAZASI\n${p.gold.toLocaleString('tr-TR')} altın · ${fmtTry(p.suggestTry)}\nGerçek para alınmaz. Onaylıyor musun?`);
    if (!yes) return Promise.resolve({ ok: false, reason: 'cancelled' });
    this.grant(p.gold);
    return Promise.resolve({ ok: true, gold: p.gold });
  }
}

interface ItemDetails {
  itemId: string;
  price: { currency: string; value: string };
}
interface PurchaseDetails {
  itemId: string;
  purchaseToken: string;
}
interface DigitalGoodsService {
  getDetails(ids: string[]): Promise<ItemDetails[]>;
  listPurchases(): Promise<PurchaseDetails[]>;
  consume(token: string): Promise<void>;
}
type DgWindow = Window & { getDigitalGoodsService?: (method: string) => Promise<DigitalGoodsService> };

const PLAY = 'https://play.google.com/billing';

/** Google Play Billing (yalnızca Play'den kurulan TWA içinde çalışır). */
class PlayStore implements Store {
  readonly name = 'play';
  private service: DigitalGoodsService | null = null;
  private prices = new Map<string, string>();

  constructor(private readonly grant: (gold: number) => void) {
    void this.init();
  }

  private async init(): Promise<void> {
    try {
      const svc = await (window as DgWindow).getDigitalGoodsService!(PLAY);
      if (!svc) return;
      this.service = svc;
      const details = await svc.getDetails(GOLD_PACKS.map((p) => p.id));
      for (const d of details) {
        const v = Number(d.price.value);
        this.prices.set(d.itemId, new Intl.NumberFormat('tr-TR', { style: 'currency', currency: d.price.currency }).format(v));
      }
      await this.finishPending();
    } catch (e) {
      console.warn('Play Billing açılamadı', e);
      this.service = null;
    }
  }

  /** Tüketilmemiş alımlar: altını verilmediyse ver, sonra tüket. */
  private async finishPending(): Promise<void> {
    const svc = this.service;
    if (!svc) return;
    const granted = readGranted();
    for (const p of await svc.listPurchases()) {
      const pack = packOf(p.itemId);
      if (!pack) continue;
      if (!granted.includes(p.purchaseToken)) {
        this.grant(pack.gold);
        writeGranted([...granted, p.purchaseToken]);
      }
      await svc.consume(p.purchaseToken);
      writeGranted(readGranted().filter((t) => t !== p.purchaseToken));
    }
  }

  ready(): boolean {
    return this.service !== null && navigator.onLine;
  }

  price(id: string): string | null {
    return this.prices.get(id) ?? null;
  }

  async buy(id: string): Promise<BuyResult> {
    const svc = this.service;
    const pack = packOf(id);
    if (!svc || !pack) return { ok: false, reason: 'unavailable' };
    let response: PaymentResponse;
    try {
      const req = new PaymentRequest([{ supportedMethods: PLAY, data: { sku: id } }], {
        total: { label: 'Toplam', amount: { currency: 'TRY', value: '0' } },
      });
      response = await req.show();
    } catch (e) {
      const name = (e as { name?: string }).name;
      return name === 'AbortError' ? { ok: false, reason: 'cancelled' } : { ok: false, reason: 'error', message: String(e) };
    }
    const token = (response.details as { purchaseToken?: string }).purchaseToken;
    if (!token) {
      await response.complete('fail');
      return { ok: false, reason: 'error' };
    }
    // Önce altını ver ve jetonu kaydet (uygulama kapanırsa açılışta tekrar verilmesin), sonra tüket
    this.grant(pack.gold);
    writeGranted([...readGranted(), token]);
    try {
      await svc.consume(token);
      writeGranted(readGranted().filter((t) => t !== token));
      await response.complete('success');
    } catch (e) {
      // Tüketme sonra açılışta yeniden denenir; altın zaten verildi
      console.warn('Satın alma tüketilemedi', e);
      await response.complete('success').catch(() => {});
    }
    return { ok: true, gold: pack.gold };
  }
}

function readGranted(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(GRANTED_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function writeGranted(list: string[]): void {
  try {
    localStorage.setItem(GRANTED_KEY, JSON.stringify(list.slice(-20)));
  } catch {
    // depolama kapalı
  }
}

let current: Store | null = null;

/**
 * Mağazayı kurar. `grant` satın alınan altını oyuncuya verir ve kaydeder (açılışta bekleyen
 * alım tamamlanırken de çağrılabilir, o yüzden oyun hazır olunca kurulmalı).
 */
export function initStore(grant: (gold: number) => void): Store {
  if (current) return current;
  let pref: string | null = null;
  try {
    const q = new URLSearchParams(location.search).get('magaza');
    if (q === 'demo') localStorage.setItem(PREF_KEY, 'demo');
    else if (q === 'kapali') localStorage.removeItem(PREF_KEY);
    pref = localStorage.getItem(PREF_KEY);
  } catch {
    // depolama kapalı
  }
  // Play sürümünde (TWA) deneme mağazası hiç açılmaz: gerçek ödeme varken bedava altın olmasın
  if ('getDigitalGoodsService' in window && 'PaymentRequest' in window) current = new PlayStore(grant);
  else if (pref === 'demo') current = new DemoStore(grant);
  else current = new NoStore();
  return current;
}

export function store(): Store {
  return current ?? new NoStore();
}
