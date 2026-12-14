/**
 * Klavye, fare tekerleği ve dokunmatik katmanın ortak girdi durumu.
 * "pressed" tuşlar kare başına bir kez okunur. Dokunmatik düğmeler aynı tuş kodlarını
 * sanal olarak üretir (press/release/tap), böylece oyun mantığı girdi türünü bilmez.
 */
export class Input {
  private readonly down = new Set<string>();
  private readonly virtual = new Set<string>();
  private readonly pressed = new Set<string>();
  wheel = 0;
  /** Dokunmatik dümen: -1 (sancak/sağ) … +1 (iskele/sol); null = kullanılmıyor. */
  steerAxis: number | null = null;
  /** Son kullanılan girdi türü (ipucu metinleri için). */
  lastDevice: 'keys' | 'touch' = 'keys';
  onDeviceChange: ((d: 'keys' | 'touch') => void) | null = null;

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (e.code === 'F1' || e.code === 'Tab') e.preventDefault();
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT' && e.code !== 'Escape' && e.code !== 'F1') return;
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
      this.setDevice('keys');
    });
    target.addEventListener('keyup', (e) => this.down.delete(e.code));
    target.addEventListener('blur', () => {
      this.down.clear();
      this.virtual.clear();
      this.steerAxis = null;
    });
    target.addEventListener(
      'wheel',
      (e) => {
        this.wheel += e.deltaY;
      },
      { passive: true },
    );
    target.addEventListener(
      'touchstart',
      () => this.setDevice('touch'),
      { passive: true, capture: true },
    );
  }

  setDevice(d: 'keys' | 'touch'): void {
    if (this.lastDevice === d) return;
    this.lastDevice = d;
    this.onDeviceChange?.(d);
  }

  /** Sanal tuşu basılı tut (dokunmatik düğme). */
  press(code: string): void {
    if (!this.virtual.has(code)) this.pressed.add(code);
    this.virtual.add(code);
  }

  release(code: string): void {
    this.virtual.delete(code);
  }

  /** Tek seferlik basış (ör. yelken +). */
  tap(code: string): void {
    this.pressed.add(code);
  }

  isDown(code: string): boolean {
    return this.down.has(code) || this.virtual.has(code);
  }

  wasPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  /** Dümen hedefi: klavye öncelikli, yoksa dokunmatik eksen. */
  steer(): number {
    const keys = (this.isDown('KeyA') ? 1 : 0) - (this.isDown('KeyD') ? 1 : 0);
    if (keys !== 0) return keys;
    return this.steerAxis ?? 0;
  }

  endFrame(): void {
    this.pressed.clear();
    this.wheel = 0;
  }
}
