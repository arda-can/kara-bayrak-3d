import { DEFAULT_QUALITY, RESOLUTION_CHOICES, parseQuality, type QualitySettings, type ResolutionSetting } from '../render/quality';
import { button, el } from './dom';

export interface Settings {
  /** Ses seviyesi (0-1): top, isabet ve su sesleri. */
  volume: number;
  /** Müzik seviyesi (0-1). */
  music: number;
  /** Fare tekerleği yakınlaştırma hassasiyeti. */
  cameraSensitivity: number;
  /** Grafik kalitesi: çözünürlük ve gölge. */
  quality: QualitySettings;
}

const SETTINGS_KEY = 'karaBayrak.settings';
export const DEFAULT_SETTINGS: Settings = { volume: 0.7, music: 0.4, cameraSensitivity: 1, quality: { ...DEFAULT_QUALITY } };

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
    return {
      volume: typeof raw.volume === 'number' ? Math.min(1, Math.max(0, raw.volume)) : DEFAULT_SETTINGS.volume,
      music: typeof raw.music === 'number' ? Math.min(1, Math.max(0, raw.music)) : DEFAULT_SETTINGS.music,
      cameraSensitivity:
        typeof raw.cameraSensitivity === 'number' ? Math.min(3, Math.max(0.2, raw.cameraSensitivity)) : DEFAULT_SETTINGS.cameraSensitivity,
      quality: parseQuality(raw.quality),
    };
  } catch {
    return { ...DEFAULT_SETTINGS, quality: { ...DEFAULT_QUALITY } };
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* yok say */
  }
}

function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface MenuApi {
  settings: Settings;
  /** Hata ayıklama açık mı (F1 ipucunu göstermek için). */
  debug: boolean;
  restartTutorial(): void;
  /** Oynanış kaydı (varsayılan kapalı, yalnızca yerel). */
  telemetry: {
    enabled(): boolean;
    set(on: boolean): void;
    count(): number;
    exportJson(): string;
    clear(): void;
  };
  /** Ses seviyesi değişti: örnek top sesi çal. */
  previewSound(): void;
  /** Kalite ayarı değişti: çizimi hemen güncelle. */
  qualityChanged(): void;
  hasSave(): boolean;
  newGame(): void;
  continueGame(): void;
  resume(): void;
  saveNow(): void;
  toMainMenu(): void;
}

type Screen = 'main' | 'pause' | 'settings' | 'confirmNew';

/** Ana menü, duraklat menüsü ve ayarlar. */
export class Menus {
  private readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private screen: Screen = 'main';
  private back: Screen = 'main';
  private pauseNote = '';

  constructor(
    parent: HTMLElement,
    private readonly api: MenuApi,
  ) {
    this.root = el('div', 'overlay menu', undefined, parent);
    this.panel = el('div', 'menu-panel', undefined, this.root);
    this.root.hidden = true;
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  showMain(): void {
    this.show('main');
  }

  /** `note`: duraklatma nedeni (örn. sekme arka plana alındı); oyuncu "Devam"a basana kadar oyun akmaz. */
  showPause(note?: string): void {
    this.pauseNote = note ?? '';
    this.show('pause');
  }

  hide(): void {
    this.root.hidden = true;
  }

  /** ESC: ayarlardan geri döner; duraklat menüsünde oyuna devam eder. true dönerse işlendi. */
  escape(): boolean {
    if (this.screen === 'settings' || this.screen === 'confirmNew') {
      this.show(this.back);
      return true;
    }
    return false;
  }

  private show(screen: Screen): void {
    this.screen = screen;
    this.root.hidden = false;
    this.root.classList.toggle('main', screen === 'main' || (screen !== 'pause' && this.back === 'main'));
    const p = this.panel;
    p.replaceChildren();

    if (screen === 'main') {
      this.back = 'main';
      el('div', 'flag-icon', undefined, p).innerHTML =
        '<svg viewBox="0 0 64 48" width="84" height="63" aria-hidden="true">' +
        '<rect x="5" y="2" width="3.5" height="45" rx="1.5" fill="#c9a36b"/>' +
        '<path d="M8.5 5 Q22 0 34 6 T60 6 V32 Q46 37 34 31 T8.5 32 Z" fill="#141418" stroke="#000" stroke-width="1"/>' +
        '<circle cx="33" cy="15" r="5.5" fill="#f3ead2"/><rect x="30" y="18" width="6" height="4" rx="1" fill="#f3ead2"/>' +
        '<circle cx="31" cy="14.5" r="1.3" fill="#141418"/><circle cx="35" cy="14.5" r="1.3" fill="#141418"/>' +
        '<path d="M24 22 L42 29 M42 22 L24 29" stroke="#f3ead2" stroke-width="2.4" stroke-linecap="round"/></svg>';
      el('h1', 'title', 'Kara Bayrak', p);
      el('div', 'subtitle', 'Şalupadan Korsan Krallığına', p);
      const cont = button('Devam Et', () => this.api.continueGame(), 'btn big', p);
      cont.disabled = !this.api.hasSave();
      button('Yeni Oyun', () => (this.api.hasSave() ? this.show('confirmNew') : this.api.newGame()), 'btn big primary', p);
      button('Ayarlar', () => this.show('settings'), 'btn big', p);
      el('div', 'controls hide-touch', `W/S yelken · A/D dümen · Q/E borda ateşi · F borda / liman · M harita · J defter · ESC duraklat${this.api.debug ? ' · F1 hata ayıklama' : ''}`, p);
    } else if (screen === 'pause') {
      this.back = 'pause';
      el('h1', 'title small', 'Duraklatıldı', p);
      if (this.pauseNote) el('div', 'subtitle', this.pauseNote, p);
      button('Devam', () => this.api.resume(), 'btn big primary', p);
      button('Kaydet', () => this.api.saveNow(), 'btn big', p);
      button('Ayarlar', () => this.show('settings'), 'btn big', p);
      button('Ana Menü', () => this.api.toMainMenu(), 'btn big', p);
      el('div', 'controls hide-touch', 'W/S yelken · A/D dümen · Q/E borda ateşi · F borda / liman · M harita · J defter', p);
    } else if (screen === 'confirmNew') {
      el('h1', 'title small', 'Yeni Oyun', p);
      el('div', 'subtitle', 'Mevcut kayıt silinecek. Emin misin?', p);
      button('Evet, yeni oyun başlat', () => this.api.newGame(), 'btn big primary', p);
      button('Vazgeç', () => this.show(this.back), 'btn big', p);
    } else {
      const s = this.api.settings;
      let confirmDelete = false;
      el('h1', 'title small', 'Ayarlar', p);
      const slider = (label: string, min: number, max: number, step: number, value: number, set: (v: number) => void, show: (v: number) => string, disabled = false): HTMLInputElement => {
        const row = el('label', 'setting', undefined, p);
        el('span', undefined, label, row);
        const input = el('input', undefined, undefined, row);
        input.disabled = disabled;
        if (disabled) row.classList.add('disabled');
        input.type = 'range';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.value = String(value);
        const out = el('span', 'setting-val', show(value), row);
        input.addEventListener('input', () => {
          const v = Number(input.value);
          set(v);
          out.textContent = show(v);
          saveSettings(s);
        });
        return input;
      };
      // Bırakınca örnek bir top sesi çalar: seviye hemen duyulsun
      slider('Ses seviyesi', 0, 1, 0.05, s.volume, (v) => (s.volume = v), (v) => (v > 0 ? `%${Math.round(v * 100)}` : 'Kapalı')).addEventListener('change', () => this.api.previewSound());
      slider('Müzik', 0, 1, 0.05, s.music, (v) => (s.music = v), (v) => (v > 0 ? `%${Math.round(v * 100)}` : 'Kapalı'));
      slider('Yakınlaştırma hassasiyeti', 0.2, 3, 0.1, s.cameraSensitivity, (v) => (s.cameraSensitivity = v), (v) => `x${v.toFixed(1)}`);
      // Grafik: çözünürlük (otomatik = piksel bütçesi) ve gölge. Anında uygulanır.
      const choice = <T extends string | number | boolean>(label: string, hint: string, options: readonly [T, string][], current: T, pick: (v: T) => void) => {
        const row = el('div', 'setting choice', undefined, p);
        el('span', undefined, label, row);
        const group = el('div', 'choice-group', undefined, row);
        for (const [value, text] of options) {
          const b = button(text, () => {
            pick(value);
            saveSettings(s);
            this.api.qualityChanged();
            this.show('settings');
          }, `btn small${value === current ? ' picked' : ''}`, group);
          b.title = hint;
        }
      };
      const resLabel = (r: ResolutionSetting): [ResolutionSetting, string] => [r, r === 'auto' ? 'Otomatik' : `%${r}`];
      choice('Çözünürlük', 'Otomatik: ekran çok yüksek çözünürlüklüyse çizim sayısını sınırlar', RESOLUTION_CHOICES.map(resLabel), s.quality.resolution, (v) => (s.quality.resolution = v));
      choice('Gölgeler', 'Kapatmak yavaş ekran kartlarında akıcılığı belirgin artırır', [[true, 'Açık'], [false, 'Kapalı']], s.quality.shadows, (v) => (s.quality.shadows = v));
      // Oynanış kaydı: yalnızca bu tarayıcıda saklanır, hiçbir yere gönderilmez.
      const t = this.api.telemetry;
      const trow = el('div', 'setting choice', undefined, p);
      el('span', undefined, 'Oynanış kaydı', trow);
      const tgroup = el('div', 'choice-group', undefined, trow);
      for (const [on, text] of [[false, 'Kapalı'], [true, 'Açık']] as const) {
        const b = button(text, () => {
          t.set(on);
          this.show('settings');
        }, `btn small${on === t.enabled() ? ' picked' : ''}`, tgroup);
        b.title = 'Denge ölçümü için yağma denemelerini ve süreleri bu tarayıcıda saklar. Hiçbir yere gönderilmez.';
      }
      el('div', 'dim center', t.enabled() ? `Kayıtlı deneme: ${t.count()} · yalnızca bu cihazda` : 'Kapalı: hiçbir şey kaydedilmez.', p);
      if (t.enabled() || t.count() > 0) {
        const tools = el('div', 'choice-group', undefined, p);
        button('JSON olarak indir', () => downloadText('kara-bayrak-oynanis-kaydi.json', t.exportJson()), 'btn small', tools);
        const del = button('Kayıtları sil', () => {
          if (!confirmDelete) {
            confirmDelete = true;
            del.textContent = 'Emin misin? Tekrar bas';
            return;
          }
          t.clear();
          confirmDelete = false;
          this.show('settings');
        }, 'btn small', tools);
      }
      button('Öğreticiyi yeniden göster', () => this.api.restartTutorial(), 'btn', p);
      button('Geri', () => this.show(this.back), 'btn big', p);
    }
  }
}
