/**
 * Uyarlanan çözünürlük ("Otomatik" ayarında): kare süresi uzun süre yüksek kalırsa çözünürlük bir kademe iner.
 * Uzun süre rahat giderse bir kademe geri çıkmayı dener; hemen yine yavaşlarsa bir daha denemez.
 * En alt kademe bile hızlandırmıyorsa (30 kareye kilitli telefon, işlemci darboğazı) tam çözünürlüğe döner ve bırakır.
 * Three.js'ten bağımsızdır, test edilir.
 */
export const SCALE_STEPS = [1, 0.85, 0.72, 0.6] as const;
/** Bir ölçüm penceresi (sn). */
const WINDOW = 2.5;
/** Ortalama kare süresi bunu aşarsa yavaş sayılır (~42 kare/sn). */
const SLOW = 1 / 42;
/** Bunun altı rahat sayılır (~55 kare/sn). */
const FAST = 1 / 55;
/** Yukarı denemeden önce rahat geçmesi gereken süre (sn). */
const CALM_SEC = 25;
/** Yükselttikten sonra bu sürede yine yavaşlarsa yükseltme bir daha denenmez (sn). */
const REGRET_SEC = 20;
/** Bundan uzun kare tek seferlik takılma sayılır; art arda bu kadar gelirse cihaz gerçekten yavaştır. */
const STALL = 0.12;
const STALLS = 4;
/** En alt kademede süre başlangıçtakinin bu oranından fazlaysa çözünürlüğü düşürmek işe yaramamıştır. */
const USELESS = 0.93;

export class AdaptiveScale {
  private level = 0;
  private sum = 0;
  private n = 0;
  private slowWindows = 0;
  private calm = 0;
  private sinceUp = Infinity;
  private locked = false;
  private stalls = 0;
  /** Tam çözünürlükteyken ölçülen yavaş kare süresi. */
  private before = 0;
  private gaveUp = false;

  get scale(): number {
    return SCALE_STEPS[this.level];
  }

  reset(): void {
    this.level = 0;
    this.locked = this.gaveUp = false;
    this.sinceUp = Infinity;
    this.settle();
  }

  /** Ölçümü baştan başlatır (menüden dönüş, liman, çözünürlük değişimi): geçiş takılmaları sayılmasın. */
  settle(): void {
    this.sum = this.n = this.slowWindows = this.calm = this.stalls = 0;
  }

  /** Bir kareyi işler; ölçek değiştiyse true. */
  sample(dt: number): boolean {
    // Tek seferlik takılma (şehir yüklenmesi, sekme değişimi) ölçümü bozmasın
    if (this.gaveUp) return false;
    this.stalls = dt > STALL ? this.stalls + 1 : 0;
    if (dt > STALL && this.stalls < STALLS) return false;
    this.sum += dt;
    this.n++;
    if (this.sum < WINDOW) return false;
    const avg = this.sum / this.n;
    const span = this.sum;
    this.sum = this.n = 0;
    this.sinceUp += span;
    if (avg > SLOW) {
      this.calm = 0;
      if (++this.slowWindows < 2) return false;
      if (this.level >= SCALE_STEPS.length - 1) {
        if (avg < this.before * USELESS) return false;
        this.level = 0;
        this.gaveUp = true;
        return true;
      }
      if (this.level === 0) this.before = avg;
      if (this.sinceUp < REGRET_SEC) this.locked = true;
      this.level++;
      this.settle();
      return true;
    }
    this.slowWindows = 0;
    this.calm = avg < FAST ? this.calm + span : 0;
    if (this.locked || this.level === 0 || this.calm < CALM_SEC) return false;
    this.level--;
    this.sinceUp = 0;
    this.settle();
    return true;
  }
}
