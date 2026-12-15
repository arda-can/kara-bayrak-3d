/**
 * Ödüllü reklam katmanı. Oyun yalnızca `ads.ready()` ve `ads.showRewarded()` bilir;
 * hangi ağın kullanıldığı burada seçilir:
 *
 *  - none : reklam yok, düğmeler hiç görünmez (varsayılan).
 *  - demo : 5 sn'lik sahte reklam katmanı. `?reklam=demo` ile açılır, `?reklam=kapali` ile kapanır
 *           (tercih localStorage'da kalır). Akışı denemek içindir, para kazandırmaz.
 *  - h5   : Google AdSense "H5 Games Ads" (Ad Placement API, `adBreak({type:'reward'})`).
 *           Derlemede `VITE_ADSENSE_CLIENT=ca-pub-…` verilince açılır. Hesap onayı gerekir.
 *
 * Kural: ödüllü reklam her seferinde oyuncunun kendi seçimidir (düğmeye basar), asla zorla açılmaz.
 */

export type AdResult = 'rewarded' | 'skipped' | 'unavailable';

export interface AdProvider {
  readonly name: 'none' | 'demo' | 'h5';
  ready(): boolean;
  showRewarded(placement: string): Promise<AdResult>;
}

const PREF_KEY = 'kb-reklam';

class NoAds implements AdProvider {
  readonly name = 'none';
  ready(): boolean {
    return false;
  }
  showRewarded(): Promise<AdResult> {
    return Promise.resolve('unavailable');
  }
}

/** Gerçek ağ bağlanmadan akışı denemek için sahte reklam. */
class DemoAds implements AdProvider {
  readonly name = 'demo';
  constructor(private seconds = 5) {}
  ready(): boolean {
    return true;
  }
  showRewarded(placement: string): Promise<AdResult> {
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'ad-demo';
      box.innerHTML =
        '<div class="ad-demo-card"><div class="ad-demo-tag">REKLAM (deneme)</div>' +
        `<div class="ad-demo-body">Burada ${placement} için ödüllü video oynar.</div>` +
        '<div class="ad-demo-count"></div><button type="button" class="btn ad-demo-close">Kapat</button></div>';
      document.body.appendChild(box);
      const count = box.querySelector('.ad-demo-count') as HTMLElement;
      const close = box.querySelector('.ad-demo-close') as HTMLButtonElement;
      let left = this.seconds;
      const tick = () => {
        count.textContent = left > 0 ? `Ödül için ${left} sn…` : 'Ödül kazanıldı ✓';
        close.textContent = left > 0 ? 'Vazgeç' : 'Kapat';
      };
      tick();
      const timer = window.setInterval(() => {
        left--;
        tick();
        if (left <= 0) window.clearInterval(timer);
      }, 1000);
      close.addEventListener('click', () => {
        window.clearInterval(timer);
        box.remove();
        resolve(left <= 0 ? 'rewarded' : 'skipped');
      });
    });
  }
}

interface AdBreakOpts {
  type: 'reward';
  name: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  beforeReward?: (showAdFn: () => void) => void;
  adDismissed?: () => void;
  adViewed?: () => void;
  adBreakDone?: (info: { breakStatus: string }) => void;
}

type AdsWindow = Window & {
  adsbygoogle?: unknown[];
  adBreak?: (o: AdBreakOpts) => void;
  adConfig?: (o: Record<string, unknown>) => void;
};

/** Google H5 Games Ads (Ad Placement API). */
class H5Ads implements AdProvider {
  readonly name = 'h5';
  private loaded = false;

  constructor(client: string, test: boolean) {
    const w = window as AdsWindow;
    w.adsbygoogle = w.adsbygoogle || [];
    w.adBreak = w.adConfig = (o: unknown) => {
      (w.adsbygoogle as unknown[]).push(o);
    };
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
    s.crossOrigin = 'anonymous';
    if (test) s.dataset.adbreakTest = 'on';
    s.onload = () => {
      this.loaded = true;
    };
    document.head.appendChild(s);
    w.adConfig!({ preloadAdBreaks: 'on', sound: 'on' });
  }

  ready(): boolean {
    return this.loaded && navigator.onLine;
  }

  showRewarded(placement: string): Promise<AdResult> {
    const w = window as AdsWindow;
    return new Promise((resolve) => {
      let result: AdResult = 'unavailable';
      w.adBreak!({
        type: 'reward',
        name: placement,
        // Oyuncu düğmeye basarak zaten onay verdi: reklam hazırsa hemen oynat
        beforeReward: (showAdFn) => showAdFn(),
        adDismissed: () => {
          result = 'skipped';
        },
        adViewed: () => {
          result = 'rewarded';
        },
        adBreakDone: () => resolve(result),
      });
    });
  }
}

function pickProvider(): AdProvider {
  let pref: string | null = null;
  try {
    const q = new URLSearchParams(location.search).get('reklam');
    if (q === 'demo') localStorage.setItem(PREF_KEY, 'demo');
    else if (q === 'kapali') localStorage.removeItem(PREF_KEY);
    pref = localStorage.getItem(PREF_KEY);
  } catch {
    // depolama kapalıysa tercih yok sayılır
  }
  if (pref === 'demo') return new DemoAds();
  const client = (import.meta.env.VITE_ADSENSE_CLIENT as string | undefined) ?? '';
  if (client && !navigator.webdriver) return new H5Ads(client, import.meta.env.VITE_ADSENSE_TEST === '1');
  return new NoAds();
}

let current: AdProvider | null = null;

/** Seçili reklam sağlayıcısı (ilk çağrıda kurulur). */
export function ads(): AdProvider {
  return (current ??= pickProvider());
}

/** Testler için sağlayıcıyı değiştirir. */
export function setAdProvider(p: AdProvider | null): void {
  current = p;
}
